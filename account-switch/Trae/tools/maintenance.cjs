'use strict';
const fs=require('node:fs/promises'),path=require('node:path'),os=require('node:os'),net=require('node:net');
const {execFile}=require('node:child_process'),{promisify}=require('node:util');
const patch=require('./patch.cjs'),{profile}=require('./profile.cjs');
const exec=promisify(execFile);
async function withAppLock(app,run){
 const key=patch.hash(path.resolve(app).toLowerCase()).slice(0,24);
 // OS-owned pipe lock also disappears if an extension host crashes.
 const address=process.platform==='win32'?'\\\\.\\pipe\\trae-multiaccount-'+key:path.join(os.tmpdir(),'trae-multiaccount-'+key+'.sock');
 const server=net.createServer(socket=>socket.destroy());
 await new Promise((resolve,reject)=>{server.once('error',e=>reject(Error(e.code==='EADDRINUSE'?'REPAIR_IN_PROGRESS':e.code)));server.listen(address,resolve)});
 try{return await run()}finally{await new Promise(resolve=>server.close(resolve))}
}
async function validateSyntax(changes){
 const dir=await fs.mkdtemp(path.join(os.tmpdir(),'trma-syntax-'));
 try{for(const [i,c] of changes.entries()){
  if(!/\.(?:js|mjs|cjs)$/.test(c.target))continue;
  const file=path.join(dir,i+path.extname(c.target));await fs.writeFile(file,c.output);
  try{await exec(process.execPath,['--check',file],{windowsHide:true,timeout:60000,maxBuffer:1024*1024,env:{...process.env,ELECTRON_RUN_AS_NODE:'1'}})}
  catch(e){if(typeof e.code==='string')throw Error('SYNTAX_CHECK_UNAVAILABLE: '+e.code);throw Error('GENERATED_SYNTAX_INVALID: '+path.basename(c.target)+' '+(e.stderr?.match(/SyntaxError: [^\r\n]+/)?.[0]||''))}
 }}finally{await fs.rm(dir,{recursive:true,force:true})}
}
async function maintain(root,app,{automatic=false,restore=false}={}){
 const disabled=path.join(root,'backups/auto-repair-disabled');
 const isDisabled=()=>fs.stat(disabled).then(()=>true,e=>{if(e.code==='ENOENT')return false;throw e});
 if(automatic&&await isDisabled())return{status:'disabled'};
 return withAppLock(app,async()=>{
  if(automatic&&await isDisabled())return{status:'disabled'};
  if(restore){
   // Persist before restoring: another extension host must not undo a manual restore.
   await fs.mkdir(path.dirname(disabled),{recursive:true});await fs.writeFile(disabled,'Manual restore: run install/repair to enable auto repair again.\n');
   await patch.uninstall(app,root);return{status:'restored'};
  }
  const p=await profile(root,app),changes=await patch.plan(app,root,p);
  await validateSyntax(changes);await patch.apply(changes,root);
  if(!automatic)await fs.rm(disabled,{force:true});
  return{status:changes.length?'repaired':'current',changed:changes.length,version:p.version,build:p.build};
 });
}
module.exports={withAppLock,validateSyntax,maintain};
