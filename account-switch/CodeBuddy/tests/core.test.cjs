const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs/promises');
const os=require('node:os');
const path=require('node:path');
const crypto=require('node:crypto');
let Vault,Coordinator;
try{({Vault}=require('../runtime/vault.cjs'));({Coordinator}=require('../runtime/coordinator.cjs'));}catch{}
const session=uid=>({account:{uid,nickname:uid,type:'personal'},auth:{accessToken:`secret-${uid}`,refreshToken:`refresh-${uid}`},accounts:[]});
test('vault encrypts tokens and preserves accounts across reopen',async t=>{
 assert.equal(typeof Vault,'function');
 const dir=await fs.mkdtemp(path.join(os.tmpdir(),'cbma-vault-'));t.after(()=>fs.rm(dir,{recursive:true,force:true}));
 const key=crypto.randomBytes(32);
 const codec={encrypt:async s=>{const iv=crypto.randomBytes(12),c=crypto.createCipheriv('aes-256-gcm',key,iv);return Buffer.concat([iv,c.getAuthTag?.call?Buffer.alloc(0):Buffer.alloc(0),c.update(s),c.final(),c.getAuthTag()]).toString('base64');},decrypt:async s=>{const b=Buffer.from(s,'base64'),c=crypto.createDecipheriv('aes-256-gcm',key,b.subarray(0,12));c.setAuthTag(b.subarray(-16));return Buffer.concat([c.update(b.subarray(12,-16)),c.final()]).toString();}};
 const vault=new Vault(dir,codec); await vault.upsert(session('a'),'工作'); await vault.upsert(session('b'),'个人');
 assert.ok(!(await fs.readFile(path.join(dir,'accounts.enc'),'utf8')).includes('secret-'));
 const reopened=new Vault(dir,codec);assert.equal((await reopened.get('a')).auth.accessToken,'secret-a');
 assert.equal((await reopened.list()).length,2);assert.ok(!JSON.stringify(await reopened.list()).includes('refreshToken'));
 await reopened.rename('a','新备注'); assert.equal((await reopened.list()).find(a=>a.id==='a').label,'新备注');
});
function setup({busy=false,fail=false}={}){
 let active=session('a'),owner='a',locks=0,changes=0;
 const host={acquire:async()=>{locks++;return'lease'},release:async()=>{locks--},assertIdle:async()=>{if(busy)throw Error('BUSY')},capture:async()=>active,prepare:async()=>session('b'),prepareHistory:async()=>({before:owner}),applyHistory:async()=>{owner='b'},restoreHistory:async j=>{owner=j.before},activate:async s=>{active=s;changes++},reconfigure:async()=>{if(fail&&active.account.uid==='b')throw Error('reconfigure failed')},verify:async()=>{},finish:async()=>{}};
 return{host,state:()=>({uid:active.account.uid,owner,locks,changes})};
}
test('busy task blocks before history or auth changes',async()=>{assert.equal(typeof Coordinator,'function');const f=setup({busy:true});await assert.rejects(new Coordinator(f.host).switchTo('b'),/BUSY/);assert.deepEqual(f.state(),{uid:'a',owner:'a',locks:0,changes:0})});
test('switch succeeds without a restart hook',async()=>{assert.equal(typeof Coordinator,'function');const f=setup();await new Coordinator(f.host).switchTo('b');assert.deepEqual(f.state(),{uid:'b',owner:'b',locks:0,changes:1})});
test('failed runtime rebind restores identity and history before releasing lock',async()=>{assert.equal(typeof Coordinator,'function');const f=setup({fail:true});await assert.rejects(new Coordinator(f.host).switchTo('b'),/reconfigure failed/);assert.deepEqual(f.state(),{uid:'a',owner:'a',locks:0,changes:2})});
test('second switch cannot enter the same transaction',async()=>{assert.equal(typeof Coordinator,'function');const f=setup();let release;f.host.prepare=()=>new Promise(r=>release=()=>r(session('b')));const c=new Coordinator(f.host),one=c.switchTo('b');while(!release)await new Promise(r=>setImmediate(r));await assert.rejects(c.switchTo('b'),/SWITCH_IN_PROGRESS/);release();await one});
test('failed rollback retains the admission lock for recovery',async()=>{assert.equal(typeof Coordinator,'function');const f=setup({fail:true});f.host.restoreHistory=async()=>{throw Error('disk failure')};await assert.rejects(new Coordinator(f.host).switchTo('b'),/RECOVERY_REQUIRED/);assert.equal(f.state().locks,1)});
test('a late busy result retires the prepared journal without changing identity',async()=>{const f=setup();let checks=0,finished=false;f.host.assertIdle=async()=>{if(++checks===2)throw Error('BUSY')};f.host.finish=async()=>{finished=true};await assert.rejects(new Coordinator(f.host).switchTo('b'),/BUSY/);assert.equal(finished,true);assert.equal(f.state().changes,0)});
