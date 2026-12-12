const {test}=require('node:test');const assert=require('node:assert/strict');
const fs=require('node:fs/promises'),path=require('node:path'),os=require('node:os');
let mod={};try{mod=require('../runtime/insights.cjs')}catch{}
test('usage revisions deduplicate, cache is a subset of input, malformed records are visible',async t=>{
 const dir=await fs.mkdtemp(path.join(os.tmpdir(),'cbma-insights-'));t.after(()=>fs.rm(dir,{recursive:true,force:true}));
 const record=n=>({timestamp:1700000000000,providerData:{conversationRequestId:'r',messageId:'m',model:'model',rawUsage:{prompt_tokens:n,completion_tokens:20,prompt_cache_hit_tokens:30,credit:0.5}}});
 const file=path.join(dir,'test.jsonl');await fs.writeFile(file,[JSON.stringify(record(90)),'{broken',JSON.stringify(record(100)),JSON.stringify({content:'SECRET PROMPT'})].join('\n'));
 assert.equal(typeof mod.readUsage,'function');const result=await mod.readUsage(file);assert.equal(result.records.length,1);assert.equal(result.records[0].total,120);assert.equal(result.records[0].cached,30);assert.equal(result.malformed,1);assert.ok(!JSON.stringify(result).includes('SECRET'));
});
test('balance snapshots whitelist fields and preserve unavailable/unlimited values',()=>{
 assert.equal(typeof mod.balanceSnapshot,'function');assert.equal(mod.balanceSnapshot('a',null,1),null);const snap=mod.balanceSnapshot('a',{usageLeft:'12.5',usageTotal:'20',accessToken:'SECRET'},1);assert.deepEqual(snap,{accountId:'a',at:1,left:12.5,total:20});assert.equal(mod.balanceSnapshot('a',{usageLeft:'unlimited'},1).left,null);assert.ok(!JSON.stringify(snap).includes('SECRET'));
});

test('usage preserves canonical model and whitelisted inline official quota for calibration',async t=>{
 const dir=await fs.mkdtemp(path.join(os.tmpdir(),'cbma-inline-'));t.after(()=>fs.rm(dir,{recursive:true,force:true}));const file=path.join(dir,'task.jsonl');
 await fs.writeFile(file,JSON.stringify({timestamp:1700000000000,providerData:{conversationRequestId:'r',messageId:'m',requestModelId:'deepseek',requestModelName:'DeepSeek Display',rawUsage:{prompt_tokens:10,completion_tokens:2,quota:{model:'deepseek',percent:20,reset_at:2000000000,token:'SECRET'}}}}));
 const r=(await mod.readUsage(file)).records[0];assert.equal(r.modelId,'deepseek');assert.equal(r.quota.percent,20);assert.equal(r.quota.resetAt,2000000000);assert.ok(!JSON.stringify(r).includes('SECRET'));
});
test('aggregate excludes fork duplicates globally and retains unknown billing attribution',()=>{
 assert.equal(typeof mod.aggregate,'function');const r={key:'r/m',at:1700000000000,input:100,output:20,total:120,cached:30,cacheWrite:0,credit:1,model:'m'};
 const result=mod.aggregate([{id:'task1',records:[r]},{id:'task2',records:[r]}],[],['a'],{days:0});assert.equal(result.totals.total,120);assert.equal(result.totals.calls,1);assert.equal(result.accounts[0].id,'unknown');assert.equal(result.tasks.length,2);
});
test('catalog scopes task metadata and opening to enrolled accounts, never accepts file paths',async t=>{
 const {DatabaseSync}=require('node:sqlite'),raw=new DatabaseSync(':memory:');t.after(()=>raw.close());raw.exec(`CREATE TABLE conversations(id TEXT,user_id TEXT,title TEXT,custom_title TEXT,workspace TEXT,workspace_display_name TEXT,workspace_authority TEXT,runtime_provider TEXT,runtime_session_id TEXT,last_message_at INTEGER,created_at INTEGER,archived_at INTEGER,deleted_at INTEGER);INSERT INTO conversations VALUES('mine','a','task',NULL,'work',NULL,'','cbc','session',1700000000000,1700000000000,NULL,NULL);INSERT INTO conversations VALUES('foreign','z','secret',NULL,'private',NULL,'','cbc','private',1700000000000,1700000000000,NULL,NULL);`);
 const dir=await fs.mkdtemp(path.join(os.tmpdir(),'cbma-scope-'));t.after(()=>fs.rm(dir,{recursive:true,force:true}));await fs.mkdir(path.join(dir,'projects','bucket'),{recursive:true});await fs.writeFile(path.join(dir,'projects','bucket','session.jsonl'),'{}\n');
 const i=new mod.Insights({catalog:async()=>({db:{all:async(sql,args)=>raw.prepare(sql).all(...args)}})},path.join(dir,'projects'),dir),report=await i.report(['a'],{days:0});assert.deepEqual(report.conversations.map(t=>t.id),['mine']);assert.ok(!JSON.stringify(report).includes('secret'));assert.ok(!JSON.stringify(report).includes('.jsonl'));assert.deepEqual(await i.resolve('mine',['a']),{id:'mine',owner:'a'});await assert.rejects(i.resolve('foreign',['a']),/ACCOUNT_NOT_ENROLLED/);await assert.rejects(i.resolve('../session.jsonl',['a']),/ACCOUNT_NOT_ENROLLED/);
});
test('display preferences reject unsupported values without persisting arbitrary fields',()=>{
 const {preferences}=require('../extension/preferences.cjs');assert.deepEqual(preferences({theme:'dark',maskAccounts:false,range:7,refreshSeconds:1,token:'secret'}),{theme:'dark',maskAccounts:false,showSessions:true,range:7,refreshSeconds:30});
});
test('todayCredit counts only evidence-owned local spending and excludes other accounts',async t=>{
 const {createHash}=require('node:crypto');
 const dir=await fs.mkdtemp(path.join(os.tmpdir(),'cbma-spend-'));t.after(()=>fs.rm(dir,{recursive:true,force:true}));
 const data=path.join(dir,'data'),projects=path.join(dir,'projects'),bucket=path.join(projects,'bucket');
 await fs.mkdir(path.join(data,'insights'),{recursive:true});await fs.mkdir(bucket,{recursive:true});
 const turn=createHash('sha256').update('req').digest('hex');
 await fs.writeFile(path.join(data,'insights','calls-1.jsonl'),JSON.stringify({turn,accountId:'a'})+'\n');
 await fs.writeFile(path.join(bucket,'task.jsonl'),JSON.stringify({timestamp:Date.now(),providerData:{conversationRequestId:'req',messageId:'msg',model:'m',rawUsage:{prompt_tokens:10,completion_tokens:5,credit:12.5}}})+'\n');
 assert.equal(await mod.todayCredit(data,projects,'a'),12.5);
 assert.equal(await mod.todayCredit(data,projects,'b'),0);
});
test('only exact native request evidence assigns usage; removed conflicting accounts remain unknown',async t=>{
 const dir=await fs.mkdtemp(path.join(os.tmpdir(),'cbma-evidence-'));t.after(()=>fs.rm(dir,{recursive:true,force:true}));const i=new mod.Insights({},dir,dir),{record}=require('../runtime/attribution.cjs');record(i.dir,'a','live-request');record(i.dir,'a','live-request');
 const ledger=await i.ledgers(['a']),turn=ledger.evidence[0].turn;assert.equal(ledger.evidence.length,1);assert.ok(!JSON.stringify(ledger.evidence).includes('live-request'));
 const r={key:'call',turn,at:1700000000000,input:10,output:2,total:12,cached:0,cacheWrite:0,credit:null,model:'m'};
 const stats=evidence=>mod.aggregate([{id:'task',records:[r]}],evidence,['a'],{days:0});assert.equal(stats(ledger.evidence).accounts[0].id,'a');assert.equal(stats([{start:0,end:Date.now(),accountId:'a'}]).accounts[0].id,'unknown');
 record(i.dir,'b','live-request');const conflict=await i.ledgers(['a']);assert.equal(conflict.evidence.length,2);assert.equal(stats(conflict.evidence).accounts[0].id,'unknown');
});
