const {test}=require('node:test');const assert=require('node:assert/strict');const vm=require('node:vm');const path=require('node:path');
async function runResume({selected=true,replay='replayed',empty=false}={}){
 const profile=await require('../tools/profile.cjs').profile(path.resolve(__dirname,'..'));
 const code=profile.files.find(f=>f.path.endsWith('Worker/index.js')).edits[0].replace;
 const calls=[];let settle;const done=new Promise(r=>settle=r);
 const ctx={Ee:{currentConversationId:selected?'task':'other',conversations:[{id:'task'}]},sr:{account:{uid:'B'}},Rdr:async(r,id)=>{calls.push(['select',id]);return selected?undefined:['selection-frame']},wp:f=>calls.push(['frames',f]),Qcr:()=>empty,Idr:async(r,id,force)=>{calls.push(['replay',id,force]);return replay},PTe:async()=>{},nd:(id,result)=>settle({result,calls}),vh:(id,error)=>settle({error,calls})};
 vm.runInNewContext(code.slice(code.indexOf('function Nws(e){'))+'}',ctx);
 ctx.Nws({id:1,method:'cbma.resume',params:{conversationId:'task'}});return done;
}
test('native restore accepts an already selected task and verifies actual harness replay',async()=>{const r=await runResume();assert.equal(r.result?.restored,true);assert.deepEqual(r.calls.find(c=>c[0]==='replay'),['replay','task',true])});
test('native restore rejects replay failure instead of accepting a snapshot-only fallback',async()=>{const r=await runResume({selected:false,replay:'failed'});assert.equal(r.error,'HISTORY_VERIFY_FAILED');assert.ok(r.calls.some(c=>c[0]==='frames'))});
test('empty task requires no historical replay',async()=>{const r=await runResume({empty:true});assert.equal(r.result?.restored,true);assert.ok(!r.calls.some(c=>c[0]==='replay'))});
test('native account attribution records only matching live turn IDs, never idle/replayed frames',async()=>{
 const profile=await require('../tools/profile.cjs').profile(path.resolve(__dirname,'..')),code=profile.files.find(f=>f.path.endsWith('Worker/index.js')).edits[0].replace;
 const fn=code.slice(code.indexOf('function __cbmaRecordTurn'),code.indexOf('function __cbmaAdmission')),calls=[];
 const ctx={ii:new Map([['task',{requestId:'ui-id',agentRequestId:'live'}],['agent',{requestId:'agent-live',agentInitiated:true}]]),EDe:e=>e.agentRequestId?e.agentRequestId:e.agentInitiated?e.requestId:undefined,sr:{account:{uid:'a'}},__cbmaAttribution:{record:(...args)=>calls.push(args)}};vm.runInNewContext(fn,ctx);ctx.__cbmaRecordTurn('task','old');ctx.__cbmaRecordTurn('task','ui-id');ctx.__cbmaRecordTurn('other','live');ctx.__cbmaRecordTurn('task',undefined);assert.equal(calls.length,0);ctx.__cbmaRecordTurn('task','live');assert.equal(calls.length,1);assert.equal(calls[0][1],'a');assert.equal(calls[0][2],'live');ctx.__cbmaRecordTurn('agent','agent-live');assert.equal(calls.length,2);assert.equal(calls[1][2],'agent-live');
});
