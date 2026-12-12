const {test}=require('node:test'),assert=require('node:assert/strict'),vm=require('node:vm'),path=require('node:path'),fs=require('node:fs/promises');
const statusWindow={createStatusBarItem:()=>({show(){},dispose(){}})};
test('status bar loads without a manager and ignores a stale balance response after account switching',async t=>{
 const commands=new Map(),ticks=[],items=[],requests=[];let delay=false,release,pauseSwitch=false,finishSwitch,panel;
 let state={currentId:'a',accounts:[{id:'a',name:'甲',usage:{usageLeft:'689.15'}}]};
 const vscode={Uri:{file:f=>({toString:()=>f})},ViewColumn:{Active:1},StatusBarAlignment:{Right:2},ProgressLocation:{Notification:1},commands:{registerCommand:(id,fn)=>{commands.set(id,fn);return{dispose(){}}},executeCommand:async(id,msg)=>{
  requests.push(msg.op);if(msg.op==='checkinNotice')return{ok:true,value:null};
  if(msg.op==='accountStatus'&&delay)return new Promise(r=>release=r);
  if(msg.op==='switch'){if(pauseSwitch)await new Promise(r=>finishSwitch=r);state={currentId:'b',accounts:[{id:'b',name:'乙',usage:{usageLeft:'123.8'}}]};}
  return{ok:true,value:state};
 }},window:{createWebviewPanel(){panel={onDidDispose(){},webview:{cspSource:'self',asWebviewUri:x=>x,onDidReceiveMessage(fn){panel.receive=fn},postMessage:async()=>{}}};return panel},createStatusBarItem(id,alignment){assert.equal(alignment,2);const item={show(){},dispose(){}};items.push(item);return item},showInformationMessage(){},showWarningMessage(){},showErrorMessage(){},withProgress:async(options,fn)=>fn()}};
 const context={extensionPath:'fixture',globalState:{get(){}},subscriptions:[]};t.after(()=>context.subscriptions.forEach(s=>s.dispose()));
 const source=await fs.readFile(path.join(__dirname,'../extension/extension.cjs'),'utf8'),module={exports:{}};
 const fakeRequire=id=>id==='vscode'?vscode:id==='node:fs/promises'?{readFile:async()=>JSON.stringify({pluginRoot:'fixture',appRoot:'app'})}:id.endsWith('profile.cjs')?{profile:async()=>({})}:id.endsWith('patch.cjs')?{plan:async()=>[],apply:async()=>{}}:id.startsWith('./')?require('../extension/'+id.slice(2)):require(id);
 vm.runInNewContext(source,{require:fakeRequire,module,setInterval:fn=>{ticks.push(fn);return 1},clearInterval(){},Buffer});await module.exports.activate(context);await new Promise(r=>setImmediate(r));
 assert.equal(items.length,1);assert.equal(items[0].text,'$(account) 甲 · 积分 689');
 delay=true;ticks[0]();await new Promise(r=>setImmediate(r));
 await commands.get('cbMultiAccount.pick')('b');assert.equal(items[0].text,'$(account) 乙 · 积分 124');
 release({ok:true,value:{currentId:'a',accounts:[{id:'a',name:'甲',usage:{usageLeft:'689.15'}}]}});await new Promise(r=>setImmediate(r));
 assert.equal(items[0].text,'$(account) 乙 · 积分 124');
 assert.ok(!requests.includes('usage'),'status refresh must not poll official usage');
 delay=false;state={accounts:[]};ticks[0]();await new Promise(r=>setImmediate(r));assert.match(items[0].text,/未登录/);
 state={currentId:'a',accounts:[{id:'a',name:'甲',usage:{usageLeft:'689.15'}}]};await commands.get('cbMultiAccount.settings')();
 pauseSwitch=true;const switching=panel.receive({op:'switch',id:'b'});await new Promise(r=>setImmediate(r));
 ticks[0]();await new Promise(r=>setImmediate(r));assert.match(items[0].text,/甲/);
 finishSwitch();await switching;assert.equal(items[0].text,'$(account) 乙 · 积分 124','completed switch must supersede a poll started during the switch');
});
test('a disposed settings panel cannot deliver stale reports to a reopened panel with reused sequence IDs',async t=>{
 const commands=new Map(),panels=[];let resolveOld;const old=new Promise(r=>resolveOld=r),state={accounts:[],phase:'idle'};
 const vscode={StatusBarAlignment:{Right:2},Uri:{file:f=>({toString:()=>f})},ViewColumn:{Active:1},commands:{registerCommand:(id,fn)=>{commands.set(id,fn);return{dispose(){}}},executeCommand:async(id,msg)=>msg?.op==='insights'?old:{ok:true,value:state}},window:{...statusWindow,showInformationMessage(){},showWarningMessage(){},createWebviewPanel(){const p={messages:[],reveal(){},onDidDispose(fn){this.close=fn},webview:{cspSource:'self',asWebviewUri:x=>x,onDidReceiveMessage(fn){p.receive=fn},postMessage:async m=>p.messages.push(m)}};panels.push(p);return p}}};
 const context={extensionPath:'fixture',globalState:{get(){},async update(){}},subscriptions:[]};t.after(()=>context.subscriptions.forEach(s=>s.dispose()));
 const source=await fs.readFile(path.join(__dirname,'../extension/extension.cjs'),'utf8'),module={exports:{}};
 const fakeRequire=id=>id==='vscode'?vscode:id==='node:fs/promises'?{readFile:async file=>file.endsWith('location.json')?JSON.stringify({pluginRoot:'fixture',appRoot:'app'}):'<html></html>'}:id.endsWith('profile.cjs')?{profile:async()=>({})}:id.endsWith('patch.cjs')?{plan:async()=>[],apply:async()=>{}}:id.startsWith('./')?require('../extension/'+id.slice(2)):require(id);
 vm.runInNewContext(source,{require:fakeRequire,module,setInterval,clearInterval,Buffer});await module.exports.activate(context);await commands.get('cbMultiAccount.settings')();const pending=panels[0].receive({op:'insights',requestId:3});panels[0].close();await commands.get('cbMultiAccount.settings')();resolveOld({ok:true,value:{stale:true}});await pending;assert.ok(!panels[1].messages.some(m=>m.type==='insights'||m.type==='settled'));assert.ok(!panels[0].messages.some(m=>m.type==='insights'));assert.equal(panels.length,2);
});

test('native success toasts work without an open manager; manual results distinguish failures and already signed in',async t=>{
 const commands=new Map(),panels=[],info=[],warnings=[],ticks=[],delivered=[];
 let automatic={id:'auto',claimed:1,already:0,failed:0,total:1,credit:100,creditKnown:true};
 let manual={id:'manual',claimed:0,already:2,failed:0,total:2,credit:0,creditKnown:true};
 const state={accounts:[],phase:'idle'};
 const vscode={StatusBarAlignment:{Right:2},Uri:{file:f=>({toString:()=>f})},ViewColumn:{Active:1},commands:{registerCommand:(id,fn)=>{commands.set(id,fn);return{dispose(){}}},executeCommand:async(id,msg)=>{if(msg.op==='checkinNotice'){const next=automatic;automatic=null;return{ok:true,value:next}}return{ok:true,value:msg.op==='checkinAll'?{...state,checkinResult:manual}:state}}},window:{...statusWindow,showInformationMessage:m=>{info.push(m);if(m.includes("获得 200 积分"))assert.equal(delivered.at(-1)?.state?.accounts[0]?.usage?.usageLeft,"500")},showWarningMessage:m=>warnings.push(m),createWebviewPanel(){const p={reveal(){},onDidDispose(fn){this.close=fn},webview:{cspSource:'self',asWebviewUri:x=>x,onDidReceiveMessage(fn){p.receive=fn},postMessage:async m=>delivered.push(JSON.parse(JSON.stringify(m)))}};panels.push(p);return p}}};
 const context={extensionPath:'fixture',globalState:{get(){},async update(){}},subscriptions:[]};t.after(()=>context.subscriptions.forEach(s=>s.dispose()));
 const source=await fs.readFile(path.join(__dirname,'../extension/extension.cjs'),'utf8'),module={exports:{}};
 const fakeRequire=id=>id==='vscode'?vscode:id==='node:fs/promises'?{readFile:async file=>file.endsWith('location.json')?JSON.stringify({pluginRoot:'fixture',appRoot:'app'}):'<html></html>'}:id.endsWith('profile.cjs')?{profile:async()=>({})}:id.endsWith('patch.cjs')?{plan:async()=>[],apply:async()=>{}}:id.startsWith('./')?require('../extension/'+id.slice(2)):require(id);
 vm.runInNewContext(source,{require:fakeRequire,module,setInterval:f=>{ticks.push(f);return 1},clearInterval(){},Buffer});await module.exports.activate(context);await new Promise(r=>setImmediate(r));
 assert.equal(panels.length,0);assert.equal(info.length,1);assert.match(info[0],/签到成功.*100 积分/);
 ticks[0]();await new Promise(r=>setImmediate(r));assert.equal(info.length,1);
 await commands.get('cbMultiAccount.settings')();await panels[0].receive({op:'checkinAll'});assert.match(info[1],/今日已签到/);assert.doesNotMatch(info[1],/签到成功/);
 state.accounts=[{id:'a',usage:{usageLeft:'500'}}];manual={id:'new',claimed:1,already:0,failed:0,total:1,credit:200,creditKnown:true};await panels[0].receive({op:'checkinAll'});assert.equal(warnings.length,0);assert.equal(delivered.some(m=>m.type==='error'),false,'balance must be delivered before success toast');
 state.accounts=[{id:'a',usage:{usageLeft:'500'}}];automatic={id:'auto-open',claimed:1,already:0,failed:0,total:1,credit:200,creditKnown:true};ticks[0]();await new Promise(r=>setImmediate(r));assert.equal(info.length,4);assert.equal(delivered.some(m=>m.type==='error'),false);
 manual={id:'failure',claimed:0,already:0,failed:2,total:2,credit:0};await panels[0].receive({op:'checkinAll'});assert.equal(warnings.length,1);assert.match(warnings[0],/未完成 2/);
});
