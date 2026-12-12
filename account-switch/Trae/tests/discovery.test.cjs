'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs/promises'),path=require('node:path'),os=require('node:os');
const {profile}=require('../tools/profile.cjs'),patch=require('../tools/patch.cjs');
const root=path.resolve(__dirname,'..'),app='D:/soft/ide/Trae CN/resources/app';

test('current IDE is supported by capabilities rather than the pinned version',async()=>{
 const p=await profile(root,app);
 assert.equal(p.version,JSON.parse(await fs.readFile(path.join(app,'product.json'),'utf8')).appVersion);
 const changes=await patch.plan(app,root,p);
 assert.ok(changes.length<=5);
 await require('../tools/maintenance.cjs').validateSyntax(changes);
});

test('compatible future metadata and renamed bundle symbols install, repeat and restore',async t=>{
 const temp=await fs.mkdtemp(path.join(os.tmpdir(),'trma-discover-'));t.after(()=>fs.rm(temp,{recursive:true,force:true}));
 const target=path.join(temp,'app'),plugin=path.join(temp,'plugin');
 const files=JSON.parse(await fs.readFile(path.join(root,'profiles/cn-3.4.30.json'),'utf8')).files;
 for(const file of files){
  let source=await fs.readFile(path.join(root,'backups',file.sha256+'.original'),'utf8');
  if(file.path==='product.json'){const p=JSON.parse(source);p.appVersion='99.9.99';p.tronBuildVersion='future';p.commit='future';source=JSON.stringify(p)}
  else source=source.replaceAll('2.3.113839','future').replace(/(?<![\/\\])\b(?:St|ye|_i|Rt|ot|Pe|Jt|di|G|oe|wn|ry|s3|sg|rK|iu|H6|fu)\b/g,x=>'future_'+x);
  await fs.mkdir(path.dirname(path.join(target,file.path)),{recursive:true});await fs.writeFile(path.join(target,file.path),source);
 }
 const productPath=path.join(target,'product.json'),product=JSON.parse(await fs.readFile(productPath,'utf8'));
 for(const file of files.filter(f=>f.path.startsWith('out/vs/')))product.checksums[file.path.slice(4)]=Buffer.from(patch.hash(await fs.readFile(path.join(target,file.path))),'hex').toString('base64').replace(/=+$/,'');
 await fs.writeFile(productPath,JSON.stringify(product));
 const p=await profile(root,target,plugin);assert.equal(p.version,'99.9.99');
 const changes=await patch.plan(target,plugin,p);assert.equal(changes.length,5);
 await require('../tools/maintenance.cjs').validateSyntax(changes);
 await patch.apply(changes,plugin);
 assert.equal((await patch.plan(target,plugin,await profile(root,target,plugin))).length,0);
 await patch.uninstall(target,plugin);
 for(const file of p.files)assert.equal(patch.hash(await fs.readFile(path.join(target,file.path))),file.sha256);
 const main=path.join(target,'out/main.js');await fs.appendFile(main,'\n// harmless vendor change');
 assert.equal((await patch.plan(target,plugin,await profile(root,target,plugin))).length,5);
 await fs.writeFile(main,(await fs.readFile(main,'utf8')).replaceAll('SANDBOX_TO_MAIN_INVOKE_FETCH_CHECKIN_CREDITS_STATUS','REMOVED_INTERFACE'));
 await assert.rejects(profile(root,target,plugin),/CAPABILITY_MISSING/);
});
