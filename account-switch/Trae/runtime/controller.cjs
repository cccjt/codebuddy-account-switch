'use strict';
const fs=require('node:fs/promises'),path=require('node:path');const {atomicWrite,validateSession}=require('./vault.cjs');
class Controller{
 constructor(vault,host,dir){this.vault=vault;this.host=host;this.journal=path.join(dir,'switch.json');this.phase='idle';this.operation=null}
 async init(){try{JSON.parse(await fs.readFile(this.journal,'utf8'));this.phase='recovery'}catch(e){if(e.code!=='ENOENT')throw e}}
 async capture(){const s=await this.host.capture();if(s)await this.vault.upsert(s);return s}
 async switchTo(id){
  if(this.phase!=='idle')throw Error(this.phase==='recovery'?'RECOVERY_REQUIRED':'SWITCH_IN_PROGRESS');this.phase='switching';
  let before,activated=false,locked=false,release=true;
  try{
   before=await this.capture();if(before?.userId===id)return{changed:false};if(!before)throw Error('CURRENT_ACCOUNT_REQUIRED');
   let target=await this.vault.get(id);const expected=validateSession(target);
   target=await this.host.refresh(target);if(validateSession(target)!==expected)throw Error('TARGET_IDENTITY_MISMATCH');await this.vault.upsert(target);
   locked=true;const reports=await this.host.freeze();if(!reports.length||reports.some(r=>!r||r.ready===false))throw Error('TASK_STATE_UNAVAILABLE');if(reports.some(r=>r.busy))throw Error('BUSY');
   if((await this.host.capture())?.userId!==before.userId)throw Error('ACCOUNT_CHANGED');
   await atomicWrite(this.journal,JSON.stringify({before:before.userId,target:id,at:Date.now()}));
   activated=true;await this.host.activate(target);await this.host.verify(target,reports);await fs.rm(this.journal,{force:true});return{changed:true};
  }catch(e){
   if(activated){try{await this.host.activate(before);await this.host.verify(before);await fs.rm(this.journal,{force:true})}catch{release=false;this.phase='recovery';throw Error('RECOVERY_REQUIRED')}}
   throw e;
  }finally{if(release){try{if(locked)await this.host.release()}finally{this.phase='idle'}}}
 }
 async recover(){
  if(this.phase==='idle')return;if(this.phase!=='recovery')throw Error('SWITCH_IN_PROGRESS');
  this.phase='recovering';
  try{
   const journal=JSON.parse(await fs.readFile(this.journal,'utf8'));
   const reports=await this.host.freeze();
   if(!reports.length||reports.some(x=>!x?.ready))throw Error('TASK_STATE_UNAVAILABLE');
   if(reports.some(x=>x.busy))throw Error('BUSY');
   let s=await this.host.capture();
   // The rollback may already have restored native auth before its task cache loaded.
   // Do not trigger another cache reset just to recover the completed rollback.
   if(s?.userId!==journal.before){
    s=await this.host.refresh(await this.vault.get(journal.before));
    if(validateSession(s)!==journal.before)throw Error('TARGET_IDENTITY_MISMATCH');
    await this.vault.upsert(s);await this.host.activate(s);
   }
   await this.host.verify(s);await fs.rm(this.journal,{force:true});
   await this.host.release();this.phase='idle';
  }catch(e){this.phase='recovery';throw e}
 }
}
module.exports={Controller};
