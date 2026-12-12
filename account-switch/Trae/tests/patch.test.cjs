'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs/promises'),path=require('node:path'),os=require('node:os');
const patch=require('../tools/patch.cjs'),{profile}=require('../tools/profile.cjs');
test('real installed build anchors, checksum patching, idempotence and restore',async t=>{
 const root=path.resolve(__dirname,'..'),app='D:/soft/ide/Trae CN/resources/app',p=await profile(root),changes=await patch.plan(app,root,p);
 assert.ok(changes.length<=p.files.length);
 const installed=await patch.manifest(root);
 const temp=await fs.mkdtemp(path.join(os.tmpdir(),'trma-patch-'));t.after(()=>fs.rm(temp,{recursive:true,force:true}));const fixture=path.join(temp,'app'),plugin=path.join(temp,'plugin');
 for(const f of p.files){const target=path.join(fixture,f.path);await fs.mkdir(path.dirname(target),{recursive:true});const record=installed.files.find(x=>path.resolve(x.target)===path.resolve(app,f.path));const source=record?.backup||path.join(app,f.path);assert.equal(patch.hash(await fs.readFile(source)),f.sha256);await fs.copyFile(source,target)}
 const plan=await patch.plan(fixture,plugin,p);assert.equal(plan.length,5);await patch.apply(plan,plugin);assert.equal((await patch.plan(fixture,plugin,p)).length,0);
 const product=JSON.parse(await fs.readFile(path.join(fixture,'product.json'),'utf8'));for(const f of p.files.filter(f=>f.path.startsWith('out/vs/workbench/'))){const hash=Buffer.from(patch.hash(await fs.readFile(path.join(fixture,f.path))),'hex').toString('base64').replace(/=+$/,'');assert.equal(product.checksums[f.path.slice(4)],hash)}
 await patch.uninstall(fixture,plugin);for(const f of p.files)assert.equal(patch.hash(await fs.readFile(path.join(fixture,f.path))),f.sha256);
 await fs.appendFile(path.join(fixture,'out/main.js'),'\n// unknown vendor change');await assert.rejects(patch.plan(fixture,plugin,p),/UNSUPPORTED_BUILD/);
});
