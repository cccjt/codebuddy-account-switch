'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs/promises'),path=require('node:path'),os=require('node:os');
const patch=require('../tools/patch.cjs');
async function fixture(t){
 const temp=await fs.mkdtemp(path.join(os.tmpdir(),'trma-path-'));
 t.after(()=>fs.rm(temp,{recursive:true,force:true}));
 const app=path.join(temp,'App'),plugin=path.join(temp,'Plugin'),target=path.join(app,'out/main.js'),original='const vendor = 1;';
 await fs.mkdir(path.dirname(target),{recursive:true});await fs.writeFile(target,original);
 const profile=value=>({files:[{path:'out/main.js',sha256:patch.hash(original),edits:[{find:original,replace:original+' globalThis.__trma = '+value+';'}]}]});
 await patch.apply(await patch.plan(app,plugin,profile(1)),plugin);
 return{app,plugin,target,original,profile};
}
test('Windows path casing preserves backup recognition, upgrade records and restore',{skip:process.platform!=='win32'},async t=>{
 const {app,plugin,target,original,profile}=await fixture(t),alternate=app.toLowerCase().replaceAll('\\','/');
 assert.equal((await patch.originalSources(alternate,plugin,['out/main.js'])).get('out/main.js'),original);
 assert.equal((await patch.plan(alternate,plugin,profile(1))).length,0);
 await patch.apply(await patch.plan(alternate,plugin,profile(2)),plugin);
 assert.equal((await patch.manifest(plugin)).files.length,1);
 await patch.uninstall(app.toUpperCase(),plugin);
 assert.equal(await fs.readFile(target,'utf8'),original);
});
test('case-insensitive lookup still rejects modified patches and corrupt backups',{skip:process.platform!=='win32'},async t=>{
 const {app,plugin,target}=await fixture(t),alternate=app.toLowerCase(),installed=await fs.readFile(target,'utf8');
 await fs.appendFile(target,' // unknown change');
 await assert.rejects(patch.originalSources(alternate,plugin,['out/main.js']),/UNRECOGNIZED_PATCH/);
 await fs.writeFile(target,installed);
 const m=await patch.manifest(plugin);await fs.appendFile(m.files[0].backup,' // damaged');
 await assert.rejects(patch.originalSources(alternate,plugin,['out/main.js']),/BACKUP_CORRUPT/);
});
test('restore rejects a similarly named sibling application before writing',{skip:process.platform!=='win32'},async t=>{
 const {app,plugin,target}=await fixture(t),before=await fs.readFile(target,'utf8');
 await assert.rejects(patch.uninstall(app+'-other',plugin),/INVALID_PATCH_PATH/);
 assert.equal(await fs.readFile(target,'utf8'),before);
});
