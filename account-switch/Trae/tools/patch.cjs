'use strict';
const fs=require('node:fs/promises');const path=require('node:path');const crypto=require('node:crypto');const {atomicWrite}=require('../runtime/vault.cjs');
const hash=text=>crypto.createHash('sha256').update(text).digest('hex');
// Windows IDE paths can differ in drive/folder casing between the CLI and host.
const pathKey=value=>{const resolved=path.resolve(value);return process.platform==='win32'?resolved.toLowerCase():resolved};
const samePath=(a,b)=>pathKey(a)===pathKey(b);
async function manifest(plugin){try{return JSON.parse(await fs.readFile(path.join(plugin,'backups','manifest.json'),'utf8'))}catch(e){if(e.code==='ENOENT')return{version:1,files:[]};throw e}}
function child(root,relative){const absolute=path.resolve(root,relative),base=pathKey(root)+path.sep;if(!pathKey(absolute).startsWith(base))throw Error('INVALID_PATCH_PATH');return absolute}
async function originalSources(app,plugin,files){
 const previous=await manifest(plugin),sources=new Map();
 for(const relative of files){
  const target=child(app,relative),current=await fs.readFile(target,'utf8'),digest=hash(current),old=previous.files.find(x=>samePath(x.target,target));
  let original=current;
  if(old&&(old.patchedHash===digest||old.previousPatchedHash===digest)){
   original=await fs.readFile(old.backup,'utf8');if(hash(original)!==old.originalHash)throw Error('BACKUP_CORRUPT');
  }else if(/__trma|\[TraeMultiAccount\]|traeMultiAccount\.bridge/.test(current))throw Error(`UNRECOGNIZED_PATCH: ${relative}`);
  sources.set(relative,original);
 }
 return sources;
}
async function plan(app,plugin,profile){
 const previous=await manifest(plugin),changes=[],verified=new Map();
 for(const file of profile.files){
  const target=child(app,file.path),before=await fs.readFile(target,'utf8'),current=hash(before);
  const old=previous.files.find(x=>samePath(x.target,target));
  let original=before;
  if(old&&(old.patchedHash===current||old.previousPatchedHash===current)){
   original=await fs.readFile(old.backup,'utf8');
   if(hash(original)!==old.originalHash)throw Error('BACKUP_CORRUPT');
  }
  if(hash(original)!==file.sha256)throw Error(`SOURCE_CHANGED: ${file.path}`);
  let output=original;
  for(const edit of file.edits){if(output.split(edit.find).length!==(edit.count??1)+1)throw Error(`ANCHOR_NOT_UNIQUE: ${file.path}`);output=output.split(edit.find).join(edit.replace)}
  if(file.checksumTargets){
   if(file.path!=='product.json'||!Array.isArray(file.checksumTargets))throw Error('INVALID_CHECKSUM_PROFILE');
   const product=JSON.parse(original),base64=hex=>Buffer.from(hex,'hex').toString('base64').replace(/=+$/,'');
   for(const relative of file.checksumTargets){
    const source=verified.get(relative);
    if(!source||!relative.startsWith('out/'))throw Error('CHECKSUM_TARGET_UNVERIFIED');
    const expected=base64(source.originalHash),replacement=base64(source.patchedHash),key=relative.slice(4);
    if(product.checksums?.[key]!==expected)throw Error('VENDOR_CHECKSUM_MISMATCH');
    // Preserve all other metadata and formatting. Never accept arbitrary current bytes.
    const anchor=JSON.stringify(expected);
    if(output.split(anchor).length!==2)throw Error('CHECKSUM_ANCHOR_NOT_UNIQUE');
    output=output.replace(anchor,JSON.stringify(replacement));
   }
  }
  const patchedHash=hash(output);
  verified.set(file.path,{originalHash:hash(original),patchedHash});
  if(current===patchedHash)continue;
  changes.push({target,before,beforeHash:current,original,output,originalHash:hash(original),patchedHash});
 }
 return changes;
}
async function apply(changes,plugin){
 if(!changes.length)return;
 const previous=await manifest(plugin),done=[];
 // Check all targets again before any mutation, then preserve originals and intent.
 for(const c of changes)if(hash(await fs.readFile(c.target))!==c.beforeHash)throw Error('PATCH_TARGET_CHANGED');
 for(const c of changes){c.backup=path.join(plugin,'backups',`${c.originalHash}.original`);await atomicWrite(c.backup,c.original)}
 const records=changes.map(({target,backup,originalHash,patchedHash,beforeHash})=>({target,backup,originalHash,patchedHash,previousPatchedHash:beforeHash}));
 await atomicWrite(path.join(plugin,'backups','manifest.json'),JSON.stringify({version:1,files:[...previous.files.filter(p=>!records.some(r=>samePath(r.target,p.target))),...records]},null,2));
 try{for(const c of changes){if(hash(await fs.readFile(c.target))!==c.beforeHash)throw Error('PATCH_TARGET_CHANGED');await atomicWrite(c.target,c.output);done.push(c)}}
 catch(e){for(const c of done.reverse())if(hash(await fs.readFile(c.target))===c.patchedHash)await atomicWrite(c.target,c.before);await atomicWrite(path.join(plugin,'backups','manifest.json'),JSON.stringify(previous,null,2));throw e}
}
async function uninstall(app,plugin){const m=await manifest(plugin);for(const f of m.files){if(!pathKey(f.target).startsWith(pathKey(app)+path.sep))throw Error('INVALID_PATCH_PATH');const current=hash(await fs.readFile(f.target));if(current!==f.patchedHash&&current!==f.originalHash)throw Error('CHANGED_SINCE_PATCH');if(hash(await fs.readFile(f.backup))!==f.originalHash)throw Error('BACKUP_CORRUPT')}for(const f of m.files)await atomicWrite(f.target,await fs.readFile(f.backup,'utf8'));}
module.exports={hash,plan,apply,uninstall,manifest,originalSources};
