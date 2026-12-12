const{test}=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs/promises'),path=require('node:path'),os=require('node:os');
let mod={};try{mod=require('../runtime/local-quota.cjs')}catch{}
const now=new Date(2026,11,8,12).getTime(),resetAt=(now+3600000)/1000;
const rec=(key,at,total,modelId='m')=>({key,turn:key,at,modelId,total,input:total-10,output:10,credit:1});
const sample=(at,percent)=>({model:'m',percent,resetAt,at,sharedModels:[]});
test('local usage without calibration shows consumption but cannot invent remaining quota',()=>{
 const row=mod.projectQuota([rec('a',now-1000,100)],[],['m'],now,true)[0];assert.equal(row.total,100);assert.equal(row.calls,1);assert.equal(row.remaining,null);assert.equal(row.status,'learning');
});
test('same-cycle official differences calibrate token deltas and later official data corrects the estimate',()=>{
 const records=[rec('a',now-15000,1000),rec('b',now-5000,500)],samples=[sample(now-20000,20),sample(now-10000,30)];
 const row=mod.projectQuota(records,samples,['m'],now,true)[0];assert.equal(row.remaining,65);assert.equal(row.status,'estimated');assert.equal(row.intervals,1);
 const corrected=mod.projectQuota(records,[...samples,sample(now-1000,40)],['m'],now,true)[0];assert.equal(corrected.remaining,60);
});
test('expired cycles, decreasing corrections and incomplete scans do not reuse obsolete estimates',()=>{
 const records=[rec('a',now-15000,1000),rec('b',now-5000,500)],samples=[sample(now-20000,20),sample(now-10000,30)];
 assert.equal(mod.projectQuota(records,samples,['m'],now+3600001,true)[0].remaining,null);
 assert.equal(mod.projectQuota(records,samples,['m'],now,false)[0].remaining,null);
 assert.equal(mod.projectQuota(records,[...samples,sample(now-1000,10)],['m'],now,true)[0].remaining,null);
 assert.equal(mod.projectQuota(records,[samples[0],{...samples[1],resetAt:resetAt+86400}],['m'],now,true)[0].remaining,null);
});
test('officially shared pools use only their linked models, unrelated usage never changes the estimate',()=>{
 const samples=[sample(now-20000,20),sample(now-10000,30)].map(s=>({...s,sharedModels:['alias']}));
 const records=[rec('a',now-15000,1000,'alias'),rec('b',now-5000,500,'m'),rec('c',now-1000,999999,'unrelated')];
 assert.equal(mod.projectQuota(records,samples,['alias'],now,true)[0].remaining,65);
});
test('account attribution requires unique request evidence and deduplicates forked usage',()=>{
 const a=rec('a',now,100),b=rec('b',now,200),c=rec('c',now,300);
 const result=mod.ownedUsage([a,a,b,c],[{turn:'a',accountId:'one'},{turn:'b',accountId:'two'},{turn:'c',accountId:'one'},{turn:'c',accountId:'two'}],'one');
 assert.equal(result.records.length,1);assert.equal(result.records[0].total,100);assert.equal(result.unknown.length,1);
});
test('local reader survives official failure, persists calibration and never stores message text',async t=>{
 const dir=await fs.mkdtemp(path.join(os.tmpdir(),'cbma-local-quota-'));t.after(()=>fs.rm(dir,{recursive:true,force:true}));
 const projects=path.join(dir,'projects'),data=path.join(dir,'data');await fs.mkdir(path.join(projects,'bucket'),{recursive:true});
 const row={timestamp:now-1000,content:'SECRET PROMPT',providerData:{conversationRequestId:'request',messageId:'message',requestModelId:'m',requestModelName:'Model',rawUsage:{prompt_tokens:90,completion_tokens:10}}};
 await fs.writeFile(path.join(projects,'bucket','task.jsonl'),JSON.stringify(row)+'\n');require('../runtime/attribution.cjs').record(path.join(data,'insights'),'one','request');
 const reader=new mod.LocalQuota(data,projects),port={identity:'one:',accountId:'one',getIdentity:()=> 'one:',models:['m'],now,fetchOfficial:async()=>{throw Error('SECRET TOKEN')}};
 const r=await reader.read(port);assert.equal(r.local[0].total,100);assert.equal(r.officialUnavailable,true);assert.equal(r.local[0].remaining,null);assert.ok(!JSON.stringify(r).includes('SECRET'));
 port.fetchOfficial=async()=>({items:[{model:'m',percent:25,resetAt}],ageMs:0});await reader.read(port);
 const restarted=new mod.LocalQuota(data,projects);const recovered=await restarted.read({...port,fetchOfficial:async()=>({items:[]})});assert.equal(recovered.local[0].calibratedAt,now);assert.equal(recovered.local[0].remaining,null);
 let state='one:';port.getIdentity=()=>state;port.fetchOfficial=async()=>{state='two:';return{items:[]}};await assert.rejects(reader.read(port),/QUOTA_ACCOUNT_CHANGED/);
});

test('native quota enrichment strips private marker, leaves ordinary callers unchanged and uses current identity',async()=>{
 const profile=await require('../tools/profile.cjs').profile(path.resolve(__dirname,'..')),vm=require('node:vm');
 const edit=profile.files.find(f=>f.path.endsWith('codebuddyNativeChatWorker/index.js')).edits.find(e=>e.find.startsWith('async function TJi('));assert.ok(edit);
 const calls=[],ctx={sr:{account:{uid:'a'}},fOi:(id,org)=>id+':'+(org||''),__cbmaLocalQuota:{observe:async()=>{},read:async opt=>{assert.equal(opt.identity,'a:');assert.equal(opt.accountId,'a');assert.equal(await opt.getIdentity(),'a:');return{...await opt.fetchOfficial(),local:[{id:'m',total:20}]}}},record:ids=>{calls.push(ids);return{items:[]}}};
 vm.runInNewContext(edit.replace+'return record(e)};var run=TJi;',ctx);
 const ordinary=await ctx.run(['m'],()=>{},'a:');assert.equal(ordinary.local,undefined);
 const enriched=await ctx.run(['m','__cbma_local_quota_v1__'],()=>{},'a:');assert.equal(enriched.local[0].total,20);assert.ok(calls.every(ids=>ids.length===1&&ids[0]==='m'));
});

test('unattributed usage within calibration or estimate intervals prevents a numeric prediction',()=>{
 const records=[rec('a',now-15000,1000),rec('b',now-5000,500)],samples=[sample(now-20000,20),sample(now-10000,30)];
 assert.equal(mod.projectQuota(records,samples,['m'],now,true,[rec('x',now-14000,200)])[0].remaining,null);
 assert.equal(mod.projectQuota(records,samples,['m'],now,true,[rec('x',now-4000,200)])[0].remaining,null);
});
test('invalid official sample values are not coerced into calibration points',()=>{
 for(const value of [null,undefined,'',true,[],{},-1,Infinity])assert.equal(mod.sampleOf({model:'m',percent:value,resetAt},now),null);
});
test('a new shared pool supersedes expired direct data; pool changes break calibration continuity',()=>{
 const records=[rec('a',now-15000,1000,'alias'),rec('b',now-2000,500,'alias')];
 const points=[{...sample(now-30000,10),model:'alias',resetAt:(now-20000)/1000},...([sample(now-20000,20),sample(now-10000,30)].map(s=>({...s,model:'pool',sharedModels:['alias']})))];
 assert.equal(mod.projectQuota(records,points,['alias'],now,true)[0].remaining,65);
 const changed=[...points,{...sample(now-8000,30),model:'pool',sharedModels:['other']},{...sample(now-5000,30),model:'pool',sharedModels:['alias']}];
 assert.equal(mod.projectQuota(records,changed,['alias'],now,true)[0].remaining,null);
});
test('ordinary successful quota requests can accumulate calibration without opening the card',async t=>{
 const dir=await fs.mkdtemp(path.join(os.tmpdir(),'cbma-observe-'));t.after(()=>fs.rm(dir,{recursive:true,force:true}));
 const reader=new mod.LocalQuota(dir,path.join(dir,'projects')),port={identity:'one:',accountId:'one',getIdentity:()=> 'one:',now,result:{items:[{model:'m',percent:20,resetAt}]}};
 await reader.observe(port);await reader.observe({...port,now:now+1000,result:{...port.result,ageMs:1000}});
 const result=await new mod.LocalQuota(dir,path.join(dir,'projects')).read({...port,models:['m'],fetchOfficial:async()=>({items:[]})});assert.equal(result.local[0].calibratedAt,now);assert.equal(result.local[0].remaining,null);
});
test('a fresh unchanged official percentage advances the prediction baseline without losing learned rates',()=>{
 const records=[rec('a',now-15000,1000),rec('b',now-5000,500)],samples=[sample(now-20000,20),sample(now-10000,30),sample(now-1000,30)];
 const row=mod.projectQuota(records,samples,['m'],now,true)[0];assert.equal(row.remaining,70);assert.equal(row.calibratedAt,now-1000);assert.equal(row.intervals,1);
 const repeats=Array.from({length:100},(_,i)=>sample(now-999+i,30));assert.equal(mod.projectQuota(records,[...samples,...repeats],['m'],now,true)[0].remaining,70);
});
test('equivalent shared pools with different representative models retain one calibration timeline',()=>{
 const points=[sample(now-20000,20),sample(now-10000,30)].flatMap(s=>[{...s,model:'a',sharedModels:['b']},{...s,model:'b',sharedModels:['a']}]);
 const rows=mod.projectQuota([rec('r1',now-15000,1000,'a'),rec('r2',now-5000,500,'b')],points,['a','b'],now,true);
 assert.deepEqual(rows.map(r=>r.remaining),[65,65]);assert.deepEqual(rows.map(r=>r.intervals),[1,1]);
});
test('unattributed local records remain visible without being charged to the current account',async t=>{
 const dir=await fs.mkdtemp(path.join(os.tmpdir(),'cbma-unknown-'));t.after(()=>fs.rm(dir,{recursive:true,force:true}));const projects=path.join(dir,'projects'),data=path.join(dir,'data');await fs.mkdir(path.join(projects,'bucket'),{recursive:true});
 await fs.writeFile(path.join(projects,'bucket','task.jsonl'),JSON.stringify({timestamp:now-1000,providerData:{conversationRequestId:'old-request',messageId:'m',requestModelId:'m',rawUsage:{prompt_tokens:90,completion_tokens:10,credit:1.25}}}));
 const r=await new mod.LocalQuota(data,projects).read({identity:'a:',accountId:'a',getIdentity:()=> 'a:',models:['m'],now,fetchOfficial:async()=>({items:[]})});
 assert.equal(r.local[0].total,0);assert.equal(r.local[0].unattributedTotal,100);assert.equal(r.local[0].unattributedCredit,1.25);assert.equal(r.local[0].remaining,null);
 const ui=require('../runtime/quota.cjs'),read=await ui.readCurrentQuota({getUserInfo:async()=>({userId:'a'}),getModels:async()=>[{id:'m'}],getQuota:async()=>r});
 const row=ui.normalizeQuota(read.models,read.result,now)[0];assert.equal(row.id,'m');assert.equal(row.local.unattributedTotal,100);assert.equal(row.local.unattributedCredit,1.25);
});
