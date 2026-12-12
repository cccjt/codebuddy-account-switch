'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs/promises'),os=require('node:os'),path=require('node:path');
const {Vault}=require('../runtime/vault.cjs');
let BatchCheckin,createCheckinApi,dayKey,nextDayDelay;
try{({BatchCheckin,createCheckinApi,dayKey,nextDayDelay}=require('../runtime/checkin.cjs'))}catch{}
const session=id=>({account:{uid:id,nickname:id},auth:{accessToken:'token-'+id}});
async function fixture(t,overrides={}){
 assert.equal(typeof BatchCheckin,'function','batch checkin must exist');
 const dir=await fs.mkdtemp(path.join(os.tmpdir(),'cbma-checkin-'));t.after(()=>fs.rm(dir,{recursive:true,force:true}));
 const vault=new Vault(dir,{encrypt:async x=>Buffer.from(x).toString('base64'),decrypt:async x=>Buffer.from(x,'base64').toString()});
 await vault.upsert(session('a'));await vault.upsert(session('b'));
 let now=Date.parse('2026-12-08T04:00:00Z');const requests=[];
 const api={status:async s=>{requests.push(['status',s.account.uid,s.auth.accessToken]);return {state:'unclaimed'}},claim:async s=>{requests.push(['claim',s.account.uid,s.auth.accessToken]);return{state:'claimed',credit:100}},usage:async s=>({usageLeft:s.account.uid==='a'?'120':'230'}),...overrides};
 const make=()=>new BatchCheckin({vault,api,now:()=>now,onBalance:async()=>{},wait:async()=>{}}),batch=make();
 return{vault,batch,make,api,requests,setNow:n=>now=Date.parse(n)};
}
test('all saved accounts check in with their own credentials without activating an account',async t=>{
 const f=await fixture(t);await f.batch.run();
 assert.deepEqual(f.requests,[['status','a','token-a'],['claim','a','token-a'],['status','b','token-b'],['claim','b','token-b']]);
 const rows=await f.vault.list();assert.deepEqual(rows.map(a=>[a.checkin.state,a.usage.usageLeft]),[['claimed','120'],['claimed','230']]);
 assert.ok(!JSON.stringify(rows).includes('token-'));
 await f.make().run();assert.equal(f.requests.length,4,'success survives process restart');
});
test('concurrent events are serialized; an account added during a batch is included',async t=>{
 let release,started;const wait=new Promise(r=>started=r);let claims=0;
 const f=await fixture(t,{claim:async s=>{claims++;if(s.account.uid==='a'){started();await new Promise(r=>release=r)}return{state:'claimed'}}});
 const first=f.batch.run();await wait;await f.vault.upsert(session('c'));const second=f.batch.run();release();await Promise.all([first,second]);
 assert.equal(claims,3);assert.ok((await f.vault.list()).every(a=>a.checkin.state==='claimed'));
});
test('unknown or failed status never claims; a failing account does not block the next',async t=>{
 const f=await fixture(t,{status:async s=>{if(s.account.uid==='a')throw Error('Authorization token-a');return{state:'already'}}});
 await f.batch.run();const rows=await f.vault.list();assert.equal(rows[0].checkin.state,'failed');assert.equal(rows[1].checkin.state,'already');assert.equal(f.requests.length,0);
 assert.ok(!JSON.stringify(rows).includes('Authorization'));
});
test('balance failure preserves confirmed checkin; retry refreshes balance without another claim',async t=>{
 let failed=true;const f=await fixture(t,{usage:async()=>{if(failed)throw Error('offline');return{usageLeft:'321'}}});
 await f.batch.run();assert.equal((await f.vault.list())[0].checkin.state,'claimed');assert.equal((await f.vault.list())[0].checkin.balanceUpdated,false);
 failed=false;await f.batch.run({force:true});assert.equal(f.requests.length,4);assert.equal((await f.vault.list())[0].usage.usageLeft,'321');
});

test('successful accounts retry balance reads automatically before reporting completion',async t=>{
 const attempts=new Map();const f=await fixture(t,{status:async s=>s.account.uid==='a'?{state:'unclaimed'}:{state:'ineligible'},usage:async s=>{
  const n=(attempts.get(s.account.uid)||0)+1;attempts.set(s.account.uid,n);
  if(n===1)throw Error('offline');if(n===2)return null;return{usageLeft:'420'};
 }});
 const result=await f.batch.run(),rows=await f.vault.list();
 assert.equal(rows.find(a=>a.id==='a').usage?.usageLeft,'420');
 assert.equal(rows.find(a=>a.id==='a').checkin.balanceUpdated,true);
 assert.equal(attempts.has('b'),false);assert.equal(f.requests.filter(r=>r[0]==='claim').length,1);
 assert.equal(result.balancePending,0);
});

test('exhausted balance retries retain old balance and report pending without losing rewards',async t=>{
 let reads=0;const f=await fixture(t,{usage:async()=>{reads++;throw Error('offline')}});
 await f.vault.mark('a',{usage:{usageLeft:'12'}});
 const result=await f.batch.run();assert.equal(result.claimed,2);assert.equal(result.balancePending,2);
 assert.equal(reads,6);assert.equal((await f.vault.list()).find(a=>a.id==='a').usage.usageLeft,'12');
 assert.equal(f.requests.filter(r=>r[0]==='claim').length,2);
});
test('failed attempts cool down, explicit retry works, and the next day checks again',async t=>{
 let attempts=0;const f=await fixture(t,{status:async()=>{attempts++;return{state:'unknown'}}});
 await f.batch.run();await f.batch.run();assert.equal(attempts,2);await f.batch.run({force:true});assert.equal(attempts,4);
 f.setNow('2026-12-08T16:00:06Z');await f.batch.run();assert.equal(attempts,6);
 assert.equal(dayKey(Date.parse('2026-12-08T16:00:00Z')),'2026-12-09');
 assert.equal(nextDayDelay(Date.parse('2026-12-08T15:59:59Z')),6000);
});
test('expired credentials are skipped and removed accounts are never resurrected',async t=>{
 const f=await fixture(t,{claim:async s=>{await f.vault.remove(s.account.uid);return{state:'claimed'}}});
 await f.vault.upsert({...session('a'),auth:{accessToken:'token-a',expiresAt:1}});await f.batch.run();
 const rows=await f.vault.list();assert.equal(rows.length,1);assert.equal(rows[0].checkin.state,'expired');assert.deepEqual(f.requests,[['status','b','token-b']]);
});
test('official adapter strips current enterprise headers and preserves explicit account identity',async()=>{
 assert.equal(typeof createCheckinApi,'function');const calls=[];const client={
  ensureInitialized:async()=>{},getEnterpriseHeaders:()=>({'X-Enterprise-Id':'wrong','x-tenant-id':'wrong','User-Agent':'Buddy'}),
  client:{post:async(url,body,options)=>{calls.push({url,body,options});return{data:{code:0,data:url.endsWith('checkin-activity-status')?{active:true,today_checked_in:false}:{credit:100}}}}}};
 const api=createCheckinApi(client);assert.deepEqual(await api.status(session('b')),{state:'unclaimed'});assert.deepEqual(await api.claim(session('b')),{state:'claimed',credit:100});
 for(const c of calls){assert.equal(c.options.headers.Authorization,'Bearer token-b');assert.equal(c.options.headers['X-User-Id'],'b');assert.ok(!Object.keys(c.options.headers).some(k=>/enterprise|tenant/i.test(k)));assert.ok(c.options.timeout<=30000)}
 assert.equal(calls[0].url,'/v2/billing/meter/checkin-activity-status');assert.equal(calls[1].url,'/v2/billing/meter/daily-checkin');
});
test('official adapter refuses malformed status and distinguishes already checked in or inactive',async()=>{
 assert.equal(typeof createCheckinApi,'function');let response={code:0,data:{}};
 const api=createCheckinApi({ensureInitialized:async()=>{},getEnterpriseHeaders:()=>({}),client:{post:async()=>({data:response})}});
 assert.equal((await api.status(session('a'))).state,'unknown');response={code:0,data:{today_checked_in:true}};assert.equal((await api.status(session('a'))).state,'already');
 response={code:0,data:{active:false,today_checked_in:false}};assert.equal((await api.status(session('a'))).state,'inactive');
 response={code:1001};assert.equal((await api.claim(session('a'))).state,'already');
 for(const data of [undefined,null,4,'ok',[]]){response={code:0,data};assert.equal((await api.claim(session('a'))).state,'unknown')}
 response={code:55,msg:'Authorization secret'};await assert.rejects(api.claim(session('a')),/CHECKIN_FAILED/);
});
test('native integration starts all-account checkin while a task is busy and never changes current session',async t=>{
 const vm=require('node:vm'),{createRequire}=require('node:module'),{accountDirectory}=require('../runtime/profile-storage.cjs');
 const root=await fs.mkdtemp(path.join(os.tmpdir(),'cbma-checkin-host-'));t.after(()=>fs.rm(root,{recursive:true,force:true}));
 const current=session('a'),codec={encrypt:async x=>Buffer.from(x).toString('base64'),decrypt:async x=>Buffer.from(x,'base64').toString()};
 const vault=new Vault(accountDirectory(path.join(root,'data'),path.join(root,'profile')),codec);await vault.upsert(current);await vault.upsert(session('b'));
 const calls=[],listeners=[],timers=[];
 const api={ensureInitialized:async()=>{},getEnterpriseHeaders:()=>({}),getAccountUsage:async()=>({usageLeft:'200'}),client:{post:async(url,body,opts)=>{calls.push([url,opts.headers['X-User-Id']]);assert.equal(opts.headers['X-Device-Token'],'native-proof');return{data:{code:0,data:url.endsWith('checkin-activity-status')?{active:true,today_checked_in:false}:{credit:100}}}}}};
 const auth={initialized:Promise.resolve(),encryptionService:codec,apiClient:api,getCurrentSession:()=>current,getCurrentSessionAsync:async()=>current,onDidChangeSession:f=>listeners.push(f)};
 for(const n of ['login','logout','switchAccount','storeSession','refreshSessionNow'])auth[n]=()=>{throw Error('must not touch active identity')};
 const host={environmentMainService:{userDataPath:path.join(root,'profile')},codeBuddySessionService:{_runtimeOverlay:{entries:new Map([['task',{status:'Working'}]])}},nativeChatWindows:{all:()=>[]},logService:{info(){},warn(){}}};
 const file=path.join(__dirname,'../runtime/main.cjs'),module={exports:{}},nativeRequire=createRequire(file);
 vm.runInNewContext(await fs.readFile(file,'utf8'),{module,__dirname:path.join(root,'runtime'),process,require:id=>id==='electron'?{powerMonitor:{on(){},removeListener(){}},app:{once:(name,fn)=>t.after(fn)}}:nativeRequire(id),setTimeout,clearTimeout,setInterval:fn=>{timers.push(fn);return{unref(){}}},clearInterval});
 const installed=await module.exports.install({auth,host,ipcMain:{handle(){}},getDeviceHeaders:async()=>({'X-Device-Token':'native-proof'}),reconfigure:()=>{throw Error('must not reconfigure task')}});
 const result=await installed.dispatch({op:'checkinAll'});
 assert.equal(result.currentId,'a');assert.equal(result.busy,true);assert.equal(current.auth.accessToken,'token-a');
 assert.deepEqual(calls.filter(c=>c[0].endsWith('daily-checkin')).map(c=>c[1]).sort(),['a','b']);
 assert.ok(result.accounts.every(a=>a.checkin.state==='claimed'));assert.equal(result.checkinRunning,false);
 assert.equal(result.checkinResult.total,2);assert.equal(await installed.dispatch({op:'checkinNotice'}),null,'manual result is not notified again');
 const networkCount=calls.length,light=await installed.dispatch({op:'accountStatus'});
 assert.equal(light.currentId,'a');assert.equal(light.accounts.length,1);assert.equal(light.accounts[0].usage.usageLeft,'200');
 assert.equal(calls.length,networkCount,'status bar reads cached balance without official requests');
 await vault.upsert(session('c'));for(const fn of listeners)fn(session('c'));await new Promise(r=>setTimeout(r,50));
 const auto=await installed.dispatch({op:'checkinNotice'});assert.equal(auto.claimed,1);assert.equal(auto.credit,100);assert.equal(await installed.dispatch({op:'checkinNotice'}),null);
 await installed.dispatch({op:'checkinAll'});
 assert.deepEqual(calls.filter(c=>c[0].endsWith('daily-checkin')).map(c=>c[1]).sort(),['a','b','c']);
});
test('refreshing an expired saved login enables a new checkin attempt immediately',async t=>{
 const f=await fixture(t);await f.vault.upsert({...session('a'),auth:{accessToken:'old',expiresAt:1}});
 await f.batch.run();assert.equal((await f.vault.list()).find(a=>a.id==='a').checkin.state,'expired');
 await f.vault.upsert({...session('a'),auth:{accessToken:'renewed'}});await f.batch.run();
 assert.equal((await f.vault.list()).find(a=>a.id==='a').checkin.state,'claimed');
 assert.ok(f.requests.some(r=>r[0]==='claim'&&r[1]==='a'&&r[2]==='renewed'));
});
test('daily scheduler uses a single next-day timer and resumes without high-frequency polling',()=>{
 const {scheduleDaily}=require('../runtime/checkin.cjs'),{EventEmitter}=require('node:events');const powerMonitor=new EventEmitter();
 let now=Date.parse('2026-12-08T15:59:59Z'),count=0;const tasks=new Map();let index=0;
 const dispose=scheduleDaily(()=>count++,{now:()=>now,powerMonitor,setTimer:(fn,delay)=>{const id=++index;tasks.set(id,{fn,delay});return id},clearTimer:id=>tasks.delete(id)});
 assert.equal(tasks.size,1);assert.equal([...tasks.values()][0].delay,6000);
 now=Date.parse('2026-12-08T16:00:05Z');[...tasks.values()][0].fn();assert.equal(count,1);assert.equal(tasks.size,1);assert.equal([...tasks.values()][0].delay,86400000);
 powerMonitor.emit('resume');assert.equal(count,2);assert.equal(tasks.size,1);dispose();assert.equal(tasks.size,0);assert.equal(powerMonitor.listenerCount('resume'),0);
});
test('an old request cannot overwrite renewed credentials with expired cooldown',async t=>{
 let release,started;const wait=new Promise(r=>started=r),tokens=[];
 const f=await fixture(t,{status:async s=>{if(s.account.uid==='a'){tokens.push(s.auth.accessToken);if(s.auth.accessToken==='token-a'){started();await new Promise(r=>release=r);throw Error('CHECKIN_EXPIRED')}}return{state:'unclaimed'}}});
 const running=f.batch.run();await wait;await f.vault.upsert({...session('a'),auth:{accessToken:'renewed'}});const next=f.batch.run();release();await Promise.all([running,next]);
 assert.deepEqual(tokens,['token-a','renewed']);assert.equal((await f.vault.list()).find(a=>a.id==='a').checkin.state,'claimed');
});

test('WorkBuddy activity must be active and return a definite unchecked status before claiming',async()=>{
 let response={code:0,data:{today_checked_in:false}};
 const api=createCheckinApi({ensureInitialized:async()=>{},getEnterpriseHeaders:()=>({}),client:{post:async()=>({data:response})}});
 assert.equal((await api.status(session('a'))).state,'unknown');
 response={code:0,data:{active:true,today_checked_in:false}};assert.equal((await api.status(session('a'))).state,'unclaimed');
 for(const [code,want] of [[1001,'already'],[1002,'ineligible'],[1003,'ended']]){
  response={code};assert.equal((await api.claim(session('a'))).state,want);
  response={code:0,data:{code}};assert.equal((await api.claim(session('a'))).state,want);
 }
 response={code:0,data:{}};assert.equal((await api.claim(session('a'))).state,'unknown');
});

test('WorkBuddy requests use real device headers without mutating shared client defaults or identity',async()=>{
 const calls=[],client={userAgent:'RealBrowser CodeBuddy/5.0.0',ensureInitialized:async()=>{},getEnterpriseHeaders:()=>({'X-Enterprise-Id':'wrong','Authorization':'wrong','X-User-Id':'wrong'}),client:{post:async(url,body,options)=>{calls.push(options);return{data:{code:0,data:{active:true,today_checked_in:false}}}}}};
 const api=createCheckinApi(client,{getDeviceHeaders:async()=>({'X-Device-Token':'real-device-proof','Authorization':'malicious','X-Enterprise-Id':'wrong'})});
 await api.status(session('b'));
 assert.equal(calls[0].headers['X-Device-Token'],'real-device-proof');
 assert.equal(calls[0].headers.Authorization,'Bearer token-b');assert.equal(calls[0].headers['X-User-Id'],'b');
 assert.match(calls[0].headers['User-Agent'],/workbuddy\/5\.12\.3/i);assert.match(calls[0].headers['User-Agent'],/CodeBuddyMultiAccount/);
 assert.equal(client.userAgent,'RealBrowser CodeBuddy/5.0.0');assert.equal(calls[0].maxRedirects,0);
 assert.ok(!Object.keys(calls[0].headers).some(k=>/enterprise|tenant/i.test(k)));
});

test('safe failure diagnostics survive the vault without leaking server messages or credentials',async t=>{
 const api=createCheckinApi({ensureInitialized:async()=>{},getEnterpriseHeaders:()=>({}),client:{post:async()=>{throw{response:{status:403,data:{code:9876,msg:'token-secret uid-secret'}},message:'token-secret'}}}});
 const f=await fixture(t,{status:api.status});await f.batch.run();
 const rows=await f.vault.list(),c=rows[0].checkin;
 assert.equal(c.state,'failed');assert.equal(c.httpStatus,403);assert.equal(c.serverCode,9876);assert.equal(c.phase,'status');assert.equal(c.reason,'rejected');
 assert.ok(!JSON.stringify(rows).includes('secret'));assert.equal(rows[1].checkin.state,'failed');
});

test('old adapter success is rechecked; new protocol results deduplicate across restarts',async t=>{
 const f=await fixture(t);
 await f.vault.mark('a',{checkin:{day:'2026-12-08',at:Date.parse('2026-12-08T04:00:00Z'),state:'claimed',credit:100}});
 await f.batch.run();assert.ok(f.requests.some(r=>r[0]==='status'&&r[1]==='a'));
 assert.equal((await f.vault.list())[0].checkin.protocol,'workbuddy-v1');
 const count=f.requests.length;await f.make().run();assert.equal(f.requests.length,count);
});

test('unsupported endpoints never receive saved credentials and unavailable device proof is not forged',async()=>{
 let attempts=0,headers;
 const client={endpoint:'https://untrusted.invalid',ensureInitialized:async()=>{},getEnterpriseHeaders:()=>({}),client:{post:async(url,body,opts)=>{attempts++;headers=opts.headers;return{data:{code:0,data:{active:false}}}}}};
 const api=createCheckinApi(client,{getDeviceHeaders:async()=>{throw Error('device secret')}});
 await assert.rejects(api.status(session('a')),e=>e.reason==='unsupported');assert.equal(attempts,0);
 client.endpoint='https://copilot.tencent.com';assert.equal((await api.status(session('a'))).state,'inactive');
 assert.equal(headers['X-Device-Token'],undefined);assert.ok(!JSON.stringify(headers).includes('device secret'));
});

test('generated native entry wires the real device provider without account or task mutation',async()=>{
 const vm=require('node:vm'),{profile}=require('../tools/profile.cjs');
 const p=await profile(path.resolve(__dirname,'..')),edit=p.files.find(f=>f.path==='out/main.js').edits[0];
 let installed,request;const context={f:{},N:{},se(){throw Error('task must remain untouched')},fr:String,l2:async r=>{request=r;return{'X-Device-Token':'real-proof'}},__import:async()=>({install:async options=>{installed=options}}),logService:{warn(){throw Error('install failed')}},Promise};
 vm.runInNewContext(edit.replace.replace('import(','__import('),context);
 await new Promise(resolve=>setImmediate(resolve));assert.equal(installed.auth,context.f);
 const result=await installed.getDeviceHeaders();assert.equal(result['X-Device-Token'],'real-proof');assert.equal(request.kind,'other');assert.equal(request.enterpriseId,null);
});

test('endpoint changes while device proof is pending cannot redirect saved credentials',async()=>{
 let release,started,official=0,other=0;const ready=new Promise(r=>started=r);
 const transport={defaults:{baseURL:'https://copilot.tencent.com'},post:async(url,body,opts)=>{official++;assert.equal(opts.baseURL,'https://copilot.tencent.com');return{data:{code:0,data:{active:false}}}}};
 const client={endpoint:'https://copilot.tencent.com',client:transport,ensureInitialized:async()=>{},getEnterpriseHeaders:()=>({})};
 const api=createCheckinApi(client,{getDeviceHeaders:async()=>{started();await new Promise(r=>release=r);return{}}});
 const pending=api.status(session('a'));await ready;
 client.endpoint='https://untrusted.invalid';client.client={defaults:{baseURL:client.endpoint},post:async()=>{other++;return{data:{code:0,data:{active:false}}}}};
 transport.defaults.baseURL='https://untrusted.invalid';release();await pending;
 assert.equal(official,1);assert.equal(other,0);
});

test('batch notification totals count new rewards once and distinguish cached success',async t=>{
 const f=await fixture(t);const first=await f.batch.run();
 assert.equal(first.claimed,2);assert.equal(first.credit,200);assert.equal(first.creditKnown,true);assert.equal(first.failed,0);
 const again=await f.batch.run({force:true});assert.equal(again.claimed,0);assert.equal(again.already,2);assert.equal(again.credit,0);
 assert.notEqual(first.id,again.id);
});

test('automatic completion callback reports mixed results without promoting failures to success',async t=>{
 const f=await fixture(t,{status:async s=>s.account.uid==='a'?{state:'unclaimed'}:{state:'ineligible'}});const events=[];
 const batch=new BatchCheckin({vault:f.vault,api:f.api,now:()=>Date.parse('2026-12-08T04:00:00Z'),onComplete:r=>events.push(r)});
 const result=await batch.run();assert.equal(events.length,1);assert.equal(result.claimed,1);assert.equal(result.failed,1);assert.equal(result.credit,100);
 assert.ok(!JSON.stringify(result).includes('token-'));
});
