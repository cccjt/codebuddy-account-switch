'use strict';
const{test}=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs/promises'),path=require('node:path'),os=require('node:os');
let bridge={};try{bridge=require('../runtime/extension-quota.cjs')}catch{}
test('extension quota marker reaches local reader while official service receives only model IDs',async()=>{
 let seen,port;const user={userId:'a',enterpriseId:'org',accessToken:'SECRET'};
 const r=await bridge.read({models:['m','__cbma_local_quota_v1__'],dataDir:'data',getUserInfo:async()=>user,fetchOfficial:async ids=>(seen=ids,{items:[]}),readLocal:async p=>{port=p;await p.fetchOfficial();return{items:[],local:[{id:'m',total:123,credit:1}]}}});
 assert.deepEqual(seen,['m']);assert.equal(r.local[0].total,123);assert.equal(port.accountId,'a');assert.equal(await port.getIdentity(),port.identity);assert.ok(!JSON.stringify(port).includes('SECRET'));
 user.enterpriseId='changed';assert.notEqual(await port.getIdentity(),port.identity);
});
test('ordinary extension queries retain official result and accumulate calibration samples',async()=>{
 let observed;const result={items:[],ageMs:3};const r=await bridge.read({models:['m'],dataDir:'data',getUserInfo:async()=>({userId:'a'}),fetchOfficial:async()=>result,observeLocal:async p=>{observed=p}});assert.equal(r,result);assert.equal(observed.result,result);
 const fallback=await bridge.read({models:['m'],getUserInfo:async()=>{throw Error('no user')},fetchOfficial:async()=>result});assert.equal(fallback,result);
});
test('live acknowledgements attribute canonical request IDs, reject changed accounts, and expose no credentials',async t=>{
 const dir=await fs.mkdtemp(path.join(os.tmpdir(),'cbma-ext-owner-'));t.after(()=>fs.rm(dir,{recursive:true,force:true}));let account={uid:'one',enterpriseId:'org',accessToken:'SECRET'};const auth={currentSessionSubject:{getValue:()=>({account})}};
 const host={inputs:{authSource:auth},accountProvisioner:{lastProvisioned:{binding:{id:'one',organizationId:'org'}}}};const captured=bridge.capture(host);assert.ok(!JSON.stringify(captured).includes('SECRET'));
 bridge.ack(dir,host,captured,{requestId:'real-request',rootRequestId:'root-request'});bridge.ack(dir,host,captured,{requestId:'real-request'});
 account={uid:'two',enterpriseId:'org'};bridge.ack(dir,host,captured,{requestId:'wrong-account'});
 const files=await fs.readdir(dir),rows=(await fs.readFile(path.join(dir,files[0]),'utf8')).trim().split('\n').map(JSON.parse);assert.equal(rows.length,2);assert.ok(rows.every(r=>r.accountId==='one'));assert.ok(!JSON.stringify(rows).includes('real-request'));
});
test('actual pinned extension entrypoint invokes local reader instead of discarding its marker',async()=>{
 const vm=require('node:vm'),p=await require('../tools/profile.cjs').profile(path.resolve(__dirname,'..')),edit=p.files.find(f=>f.path==='extensions/genie/out/extension/index.js').edits.find(e=>e.find.startsWith('getModelFreeQuota(eu){'));
 let called;const ctx={require:()=>({read:async p=>{called=p;return{items:[],local:[{id:'m',total:1}]}}})};vm.runInNewContext('class Test{'+edit.replace+'};this.Test=Test',ctx);
 const target=new ctx.Test();target.getUserInfo=async()=>({userId:'a'});target.modelFreeQuotaService={getModelFreeQuota:async()=>({items:[]})};const r=await target.getModelFreeQuota(['m','__cbma_local_quota_v1__']);assert.equal(r.local[0].total,1);assert.ok(called.models.includes('__cbma_local_quota_v1__'));
});
test('account ownership requires the identity actually committed to the harness',()=>{
 const host={inputs:{authSource:{currentSessionSubject:{getValue:()=>({account:{uid:'B'}})}}},accountProvisioner:{lastProvisioned:{binding:{id:'A'}}}};
 assert.equal(bridge.capture(host),null);host.accountProvisioner.lastProvisioned.binding.id='B';assert.equal(bridge.capture(host).accountId,'B');
 host.accountProvisioner.lastProvisioned.binding.organizationId='other';assert.equal(bridge.capture(host),null);
});
