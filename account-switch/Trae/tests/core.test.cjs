'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs/promises'),os=require('node:os'),path=require('node:path');
const {Vault}=require('../runtime/vault.cjs');
const {Controller}=require('../runtime/controller.cjs');
const session=id=>({userId:id,token:'secret-'+id,refreshToken:'refresh-'+id,account:{scope:'marscode',username:'User '+id}});
async function setup(t){const dir=await fs.mkdtemp(path.join(os.tmpdir(),'trma-test-'));t.after(()=>fs.rm(dir,{recursive:true,force:true}));const v=new Vault(dir,{encrypt:s=>Buffer.from(s).toString('base64'),decrypt:s=>Buffer.from(s,'base64').toString()});await v.upsert(session('a'));await v.upsert(session('b'));return {dir,v}}
test('vault public state excludes credentials and concurrent saves survive',async t=>{const {v}=await setup(t);await Promise.all([v.upsert(session('c')),v.upsert(session('d'))]);assert.equal((await v.list()).length,4);assert.doesNotMatch(JSON.stringify(await v.list()),/secret-|refresh-/);assert.throws(()=>v.upsert({...session('x'),account:{scope:'saas'}}),/UNSUPPORTED/)});
test('account selector receives only official display phone, never a fabricated phone',async t=>{const {v}=await setup(t);const a=session('a');a.account.nonPlainTextMobile='138****0000';await v.upsert(a);await v.rename('a','备注');let list=await v.list();assert.equal(list.find(x=>x.id==='a').phone,'138****0000');assert.equal(list.find(x=>x.id==='b').phone,null);a.account.nonPlainTextMobile='opaque-encrypted-value';await v.upsert(a);list=await v.list();assert.equal(list.find(x=>x.id==='a').phone,null);assert.doesNotMatch(JSON.stringify(list),/secret-|refresh-|opaque-encrypted/)});
async function controller(t,overrides={}){const {dir,v}=await setup(t);let current=session('a'),released=0;const host={capture:async()=>current,freeze:async()=>[{busy:false}],refresh:async s=>s,activate:async s=>{current=s},verify:async()=>{},release:async()=>{released++},...overrides};const c=new Controller(v,host,dir);await c.init();return{c,v,current:()=>current,released:()=>released}}
test('switch is hot and stores both sessions',async t=>{const {c,v,current,released}=await controller(t);await c.switchTo('b');assert.equal(current().userId,'b');assert.equal((await v.list()).length,2);assert.equal(released(),1)});
test('busy and refresh identity mismatch cannot activate',async t=>{const a=await controller(t,{freeze:async()=>[{busy:true}]});await assert.rejects(a.c.switchTo('b'),/BUSY/);assert.equal(a.current().userId,'a');const b=await controller(t,{refresh:async()=>session('x')});await assert.rejects(b.c.switchTo('b'),/IDENTITY/);assert.equal(b.current().userId,'a')});
test('verification failure rolls back account before releasing gate',async t=>{let count=0;const a=await controller(t,{verify:async()=>{if(!count++)throw Error('VERIFY_FAILED')}});await assert.rejects(a.c.switchTo('b'),/VERIFY_FAILED/);assert.equal(a.current().userId,'a');assert.equal(a.released(),1);assert.equal(a.c.phase,'idle')});
test('failed rollback remains blocked and journal survives',async t=>{const a=await controller(t,{verify:async()=>{throw Error('FAIL')}});await assert.rejects(a.c.switchTo('b'),/RECOVERY_REQUIRED/);assert.equal(a.c.phase,'recovery');assert.equal(a.released(),0)});
test('simultaneous switches do not overlap',async t=>{let finish;const a=await controller(t,{freeze:()=>new Promise(r=>finish=r)});const p=a.c.switchTo('b');await assert.rejects(a.c.switchTo('a'),/SWITCH_IN_PROGRESS/);while(!finish)await new Promise(r=>setImmediate(r));finish([{busy:false}]);await p});

test('recovery verifies an already restored account without triggering another native reset',async t=>{
 const a=await controller(t,{freeze:async()=>[{ready:true,busy:false}],verify:async()=>{throw Error('HISTORY_VERIFY_FAILED')}});
 await assert.rejects(a.c.switchTo('b'),/RECOVERY_REQUIRED/);
 a.c.host.activate=async()=>{throw Error('UNNECESSARY_ACTIVATION')};a.c.host.verify=async()=>{};
 await a.c.recover();assert.equal(a.c.phase,'idle');assert.equal(a.released(),1);
 await assert.rejects(fs.access(a.c.journal),/ENOENT/);
});

test('recovery cannot overlap and a failed recovery remains protected',async t=>{
 const a=await controller(t,{verify:async()=>{throw Error('HISTORY_VERIFY_FAILED')}});
 await assert.rejects(a.c.switchTo('b'),/RECOVERY_REQUIRED/);
 let finish;a.c.host.freeze=()=>new Promise(r=>finish=r);
 const p=a.c.recover();while(!finish)await new Promise(r=>setImmediate(r));
 const during=a.c.phase;finish([{ready:true,busy:true}]);
 await assert.rejects(p,/BUSY/);assert.equal(during,'recovering');assert.equal(a.c.phase,'recovery');assert.equal(a.released(),0);
});
