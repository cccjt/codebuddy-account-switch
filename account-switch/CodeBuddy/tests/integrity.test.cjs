'use strict';
const{test}=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs/promises'),path=require('node:path'),os=require('node:os');
const patch=require('../tools/patch.cjs');
const checksum=s=>Buffer.from(patch.hash(s),'hex').toString('base64').replace(/=+$/,'');
async function fixture(t){
 const root=await fs.mkdtemp(path.join(os.tmpdir(),'cbma-integrity-'));t.after(()=>fs.rm(root,{recursive:true,force:true}));
 const app=path.join(root,'app'),plugin=path.join(root,'plugin');await fs.mkdir(path.join(app,'out'),{recursive:true});await fs.mkdir(plugin);
 const original='const a=1;',product=JSON.stringify({nameShort:'Buddy',checksums:{'a.js':checksum(original),'untouched.js':'vendor-value'},other:{keep:true}},null,2)+'\n';
 await fs.writeFile(path.join(app,'out/a.js'),original);await fs.writeFile(path.join(app,'product.json'),product);
 const profile=(value,metadata=true)=>({files:[{path:'out/a.js',sha256:patch.hash(original),edits:[{find:'a=1',replace:'a='+value}]},...(metadata?[{path:'product.json',sha256:patch.hash(product),edits:[],checksumTargets:['out/a.js']}]:[])]});
 return{app,plugin,original,product,profile};
}
test('patch updates only its owned checksum and restores exact vendor product on uninstall',async t=>{
 const f=await fixture(t);await patch.apply(await patch.plan(f.app,f.plugin,f.profile(2)),f.plugin);
 const actual=await fs.readFile(path.join(f.app,'out/a.js'),'utf8'),product=JSON.parse(await fs.readFile(path.join(f.app,'product.json'),'utf8'));
 assert.equal(product.checksums['a.js'],checksum(actual));assert.equal(product.checksums['untouched.js'],'vendor-value');assert.deepEqual(product.other,{keep:true});
 assert.equal((await patch.plan(f.app,f.plugin,f.profile(2))).length,0);
 await patch.apply(await patch.plan(f.app,f.plugin,f.profile(3)),f.plugin);assert.equal(JSON.parse(await fs.readFile(path.join(f.app,'product.json'),'utf8')).checksums['a.js'],checksum('const a=3;'));
 await patch.uninstall(f.app,f.plugin);assert.equal(await fs.readFile(path.join(f.app,'product.json'),'utf8'),f.product);assert.equal(await fs.readFile(path.join(f.app,'out/a.js'),'utf8'),f.original);
});
test('existing plugin with vendor checksums migrates metadata without rewriting unchanged code',async t=>{
 const f=await fixture(t);await patch.apply(await patch.plan(f.app,f.plugin,f.profile(2,false)),f.plugin);
 const changes=await patch.plan(f.app,f.plugin,f.profile(2));assert.equal(changes.length,1);assert.equal(changes[0].target,path.join(f.app,'product.json'));
 await patch.apply(changes,f.plugin);assert.equal(JSON.parse(await fs.readFile(path.join(f.app,'product.json'),'utf8')).checksums['a.js'],checksum('const a=2;'));
});
test('unknown code or metadata changes are never blessed with new checksums',async t=>{
 const f=await fixture(t);await fs.writeFile(path.join(f.app,'product.json'),f.product+' ');
 await assert.rejects(patch.plan(f.app,f.plugin,f.profile(2)),/UNSUPPORTED_BUILD/);assert.equal(await fs.readFile(path.join(f.app,'out/a.js'),'utf8'),f.original);
 await fs.writeFile(path.join(f.app,'product.json'),f.product);await fs.writeFile(path.join(f.app,'out/a.js'),'unexpected code');
 await assert.rejects(patch.plan(f.app,f.plugin,f.profile(2)),/UNSUPPORTED_BUILD/);assert.equal(await fs.readFile(path.join(f.app,'product.json'),'utf8'),f.product);
});
test('checksum metadata requires a verified earlier target and original expected digest',async t=>{
 const f=await fixture(t),p=f.profile(2);p.files[1].checksumTargets=['out/missing.js'];await assert.rejects(patch.plan(f.app,f.plugin,p),/CHECKSUM_TARGET_UNVERIFIED/);
 const wrong=f.product.replace(checksum(f.original),'wrong');await fs.writeFile(path.join(f.app,'product.json'),wrong);const q=f.profile(2);q.files[1].sha256=patch.hash(wrong);await assert.rejects(patch.plan(f.app,f.plugin,q),/VENDOR_CHECKSUM_MISMATCH/);
});
test('a concurrent target change aborts before either code or checksum mutation',async t=>{
 const f=await fixture(t),changes=await patch.plan(f.app,f.plugin,f.profile(2));await fs.writeFile(path.join(f.app,'out/a.js'),'concurrent change');
 await assert.rejects(patch.apply(changes,f.plugin),/PATCH_TARGET_CHANGED/);assert.equal(await fs.readFile(path.join(f.app,'product.json'),'utf8'),f.product);
});
