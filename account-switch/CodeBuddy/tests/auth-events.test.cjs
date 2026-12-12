const {test}=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs/promises'),path=require('node:path'),vm=require('node:vm');
const session=(uid,token=uid)=>({id:'CodeBuddy-auth',account:{id:uid,label:uid},accessToken:token,scopes:['user']});
async function patchedProvider(){
 const {profile}=require('../tools/profile.cjs'),root=path.resolve(__dirname,'..');
 const p=await profile(root),target=p.files.find(f=>f.path==='extensions/genie/out/extension/index.js');
 const source=await fs.readFile('D:/soft/ide/plugin/account-switch/CodeBuddy/backups/'+target.sha256+'.original','utf8');
 let method=source.slice(source.indexOf('async updateSessionsFromStandardAuth(){'),source.indexOf('fromStandardSession(){var',source.indexOf('async updateSessionsFromStandardAuth(){')));
 const edits=target.edits;
 for(const edit of edits)method=method.split(edit.find).join(edit.replace);
 return vm.runInNewContext('({'+method+'})',{require}).updateSessionsFromStandardAuth;
}
test('native account replacement removes old menu entries through repeated A-B-A switches',async()=>{
 const update=await patchedProvider(),events=[],menu=new Map([['A',session('A').account]]);let active=session('B');
 const provider={sessions:[session('A')],fromStandardSession:()=>active,_onDidChangeSessions:{fire:e=>{events.push(e);for(const s of e.removed)menu.delete(s.account.id);for(const s of [...e.added,...e.changed])menu.set(s.account.id,s.account)}}};
 for(const uid of ['B','A','B','A']){active=session(uid);await update.call(provider);assert.deepEqual([...menu.keys()],[uid]);assert.equal(provider.sessions.length,1)}
 assert.equal(events.length,4);assert.equal(events[0].removed[0].account.id,'A');
});
test('native token refresh changes the existing account without a remove/add cycle',async()=>{
 const update=await patchedProvider(),events=[];const next=session('A','renewed'),provider={sessions:[session('A')],fromStandardSession:()=>next,_onDidChangeSessions:{fire:e=>events.push(e)}};
 await update.call(provider);assert.equal(events.length,1);assert.equal(events[0].added.length,0);assert.equal(events[0].removed.length,0);assert.equal(events[0].changed[0].accessToken,'renewed');
 await update.call(provider);assert.equal(events.length,1);
});

test('login completion replaces the prior account and does not re-add a session already published',()=>{
 const {replaceSession}=require('../runtime/auth-events.cjs'),events=[],provider={sessions:[session('A')],_onDidChangeSessions:{fire:e=>events.push(e)}},next=session('B');
 replaceSession(provider,next);replaceSession(provider,next);
 assert.equal(events.length,1);assert.equal(events[0].removed[0].account.id,'A');assert.equal(events[0].added[0].account.id,'B');assert.equal(events[0].changed.length,0);
 assert.equal(provider.sessions[0],next);
});
