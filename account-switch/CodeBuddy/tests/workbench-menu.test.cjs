'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict'),path=require('node:path'),fs=require('node:fs/promises'),vm=require('node:vm');
test('workbench entry mounts and disposes the account menu through the pinned widget lifecycle',async()=>{
 const profile=await require('../tools/profile.cjs').profile(path.resolve(__dirname,'..'));
 const file=profile.files.find(f=>f.path==='out/codebuddy/main.js');assert.ok(file,'workbench renderer must be pinned');
 assert.ok(profile.files.find(f=>f.path==='product.json').checksumTargets.includes(file.path));
 let source=await fs.readFile('D:/soft/ide/CodeBuddy CN/resources/app/out/codebuddy/main.js','utf8');
 if(require('../tools/patch.cjs').hash(source)!==file.sha256)source=await fs.readFile('D:/soft/ide/plugin/account-switch/CodeBuddy/backups/'+file.sha256+'.original','utf8');
 let snippet=source.slice(source.indexOf('var sbe=class{'),source.indexOf(',rbe=new Set',source.indexOf('var sbe=class{')));
 for(const edit of file.edits){assert.equal(snippet.split(edit.find).length,2);snippet=snippet.replace(edit.find,edit.replace)}
 let calls=0;const context={On:()=>({info(){},error(){}}),ht:{Debug:1},nbe:()=>({destroy(){calls++}}),U:{invoke:async()=>({ok:true,value:{accounts:[]}})},module:{exports:{}}};
 // Execute the vendor lifecycle, substituting only the DOM mount boundary.
 snippet=snippet.replace(/this\.__cbmaMenu=\([\s\S]*?\)\(\{root:e,request:/,'this.__cbmaMenu=__mount({root:e,request:');
 context.__mount=()=>({dispose(){calls++}});vm.runInNewContext(snippet+';module.exports=sbe',context);
 const widget=new context.module.exports();await widget.render({},{});widget.destroy();assert.equal(calls,2);
});
test('multi-account settings reuse an editor window and send only the fixed manager command',async()=>{
 const {openManager}=require('../runtime/manage-window.cjs'),events=[];
 const editor={isAgentManagerWindow:false,focus(){events.push('focus')},sendWhenReady(...args){events.push(args)}};
 await openManager({getWindows:()=>[{isAgentManagerWindow:true},editor],openEmptyWindow(){throw Error('unnecessary new window')}},5,{});
 assert.equal(events[0],'focus');assert.equal(events[1][0],'vscode:runAction');assert.equal(events[1][2].id,'cbMultiAccount.settings');
});
test('settings open a new editor only when needed and reject an unsuitable returned window',async()=>{
 const {openManager}=require('../runtime/manage-window.cjs');let opened=0;
 const editor={isAgentManagerWindow:false,focus(){},sendWhenReady(){}};
 const windows={getWindows:()=>[],openEmptyWindow:async options=>{opened++;assert.equal(options.context,5);return[editor]}};
 await openManager(windows,5,{});assert.equal(opened,1);
 windows.openEmptyWindow=async()=>[{isAgentManagerWindow:true}];await assert.rejects(openManager(windows,5,{}),/RUNTIME_UNAVAILABLE/);
});
test('settings never focus the hidden builtin-only draft host used by the workbench',async()=>{
 const {openManager}=require('../runtime/manage-window.cjs');let opened=0,focused=0;
 const hidden={isAgentManagerWindow:false,wasHiddenOnCreate:true,config:{builtinExtensionsOnly:true},focus(){throw Error('hidden draft must stay hidden')}};
 const editor={isAgentManagerWindow:false,focus(){focused++},sendWhenReady(){}};
 await openManager({getWindows:()=>[{isAgentManagerWindow:true},hidden],openEmptyWindow:async()=>{opened++;return[editor]}},5,{});
 assert.equal(opened,1);assert.equal(focused,1);
});
