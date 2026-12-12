'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs/promises'),path=require('node:path'),os=require('node:os');
const {withAppLock,validateSyntax,maintain}=require('../tools/maintenance.cjs');
test('two windows cannot mutate the same IDE concurrently and the lock releases on failure',async()=>{
 const app=path.join(os.tmpdir(),'trma-lock-test-'+process.pid);let release;
 const first=withAppLock(app,()=>new Promise(resolve=>{release=resolve}));
 while(!release)await new Promise(r=>setTimeout(r,5));
 await assert.rejects(withAppLock(app,()=>assert.fail('must not enter')),/REPAIR_IN_PROGRESS/);
 release();await first;
 await assert.rejects(withAppLock(app,async()=>{throw Error('broken')}),/broken/);
 assert.equal(await withAppLock(app,async()=>42),42);
});
test('invalid generated JS is rejected without writing target files',async()=>{
 await assert.rejects(validateSyntax([{target:'main.js',output:'function {'}]),/GENERATED_SYNTAX_INVALID/);
 await validateSyntax([{target:'index.mjs',output:'export const a=1;'}]);
});
test('manual restore preference suppresses automatic repair before inspecting the app',async t=>{
 const root=await fs.mkdtemp(path.join(os.tmpdir(),'trma-maintenance-'));t.after(()=>fs.rm(root,{recursive:true,force:true}));
 await fs.mkdir(path.join(root,'backups'));await fs.writeFile(path.join(root,'backups/auto-repair-disabled'),'');
 assert.equal((await maintain(root,'missing-app',{automatic:true})).status,'disabled');
});
test('a restore finishing between the initial check and lock acquisition stays restored',async t=>{
 const root=await fs.mkdtemp(path.join(os.tmpdir(),'trma-restore-race-'));t.after(()=>fs.rm(root,{recursive:true,force:true}));
 const flag=path.join(root,'backups/auto-repair-disabled'),stat=fs.stat;let first=true;
 t.mock.method(fs,'stat',async function(file,...args){
  if(file===flag&&first){first=false;await fs.mkdir(path.dirname(flag));await fs.writeFile(flag,'disabled');throw Object.assign(Error('stale ENOENT'),{code:'ENOENT'})}
  return stat.call(this,file,...args);
 });
 assert.equal((await maintain(root,path.join(root,'missing-app'),{automatic:true})).status,'disabled');
});
