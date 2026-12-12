const{test}=require('node:test'),assert=require('node:assert/strict');
const quota=require('../runtime/quota.cjs');
test('task settlement refreshes once and never during generation or waiting',()=>{
 const context={model:{id:'deepseek',conversationId:'task1'},listeners:new Set};let calls=0;context.listeners.add(()=>calls++);
 const update=activity=>quota.notifyQuotaContext(context,activity,'a');
 update('idle');const initial=calls;
 for(const state of ['preparing','running','summarizing','waiting_user_input','running','waiting_background_agents','running','cancelling'])update(state);
 assert.equal(calls,initial);update('completed');assert.equal(calls,initial+1);update('completed');assert.equal(calls,initial+1);
 update('running');update('cancelled');assert.equal(calls,initial+2);
 update('running');update('error');assert.equal(calls,initial+3);
 update('running');update('interrupted');assert.equal(calls,initial+4);
});
test('context switches invalidate data without carrying task activity across accounts or conversations',()=>{
 const context={model:{id:'m',conversationId:'one'},listeners:new Set};let calls=0;context.listeners.add(()=>calls++);
 quota.notifyQuotaContext(context,'running','a');
 context.model={id:'m',conversationId:'two'};quota.notifyQuotaContext(context,'completed','a');const changed=calls;
 quota.notifyQuotaContext(context,'completed','a');assert.equal(calls,changed);
 quota.notifyQuotaContext(context,'running','a');quota.notifyQuotaContext(context,'idle','b');assert.equal(calls,changed+1);
 quota.notifyQuotaContext(context,'completed','b');assert.equal(calls,changed+1);
});
test('settlement requests a local-only balance refresh once, never at startup or on account change',()=>{
 const context={model:{id:'m',conversationId:'task'},listeners:new Set};const settled=[];
 const update=(activity,identity='a')=>quota.notifyQuotaContext(context,activity,identity,id=>settled.push(id));
 update('idle');assert.deepEqual(settled,[]);
 update('running');update('completed');assert.deepEqual(settled,['a']);
 update('completed');assert.equal(settled.length,1);
 update('running');update('idle','b');assert.deepEqual(settled,['a']);
 update('running','b');update('idle','b');assert.deepEqual(settled,['a','b']);
});
test('local consumption bridge retains fractional credits for calculation',async()=>{
 const data=await quota.readCurrentQuota({getUserInfo:async()=>({userId:'a'}),getModels:async()=>[{id:'m'}],getQuota:async()=>({items:[],local:[{id:'m',total:17955904,calls:100,credit:78.33,status:'learning'}]})});
 assert.equal(data.result.local[0].credit,78.33);
});
