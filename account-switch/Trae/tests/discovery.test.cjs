'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs/promises'),path=require('node:path'),os=require('node:os');
const {profile}=require('../tools/profile.cjs'),patch=require('../tools/patch.cjs');
const root=path.resolve(__dirname,'..'),app='D:/soft/ide/Trae CN/resources/app';
test('native busy-state additions and renames remain busy in the generated adapter',async()=>{
 const {discoverTasks}=require('../tools/discovery.cjs');
 const file='node_modules/@byted-icube/ai-modules-chat/dist/index.mjs';
 const source=(await patch.originalSources(app,root,[file])).get(file).replaceAll('WorktreeGenerating','FutureWorktreeGenerating').replace(/(\.WorktreeStatusChecking,)([\w$]+\.[\w$]+)(\.FutureWorktreeGenerating\])/g,'$1$2.FuturePreparing,$2$3');
 const found=discoverTasks(source),[ns,member]=found.legacyBusy.split('.');
 const values={Running:'run',Pending:'pending',Sending:'send',IntentRecognizing:'intent',WorktreeStatusChecking:'checking',FuturePreparing:'prepare',FutureWorktreeGenerating:'generating'};
 const busy=Function(ns,'return ['+found.legacyStates+']')({[member]:values});
 assert.ok(busy.includes('generating'));assert.ok(busy.includes('prepare'));assert.ok(!busy.includes(undefined));
});

test('duplicate native registration is rejected instead of choosing an arbitrary match',async()=>{
 const {discoverMain}=require('../tools/discovery.cjs');
 const source=(await patch.originalSources(app,root,['out/main.js'])).get('out/main.js');
 assert.throws(()=>discoverMain(source+source),/CAPABILITY_AMBIGUOUS: main.auth/);
});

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
 // Simulate a vendor updater replacing an existing patched installation wholesale.
 for(const c of changes)await fs.writeFile(c.target,c.output);
 const upgraded=await patch.originalSources(app,root,files.map(f=>f.path));
 for(const [relative,source] of upgraded)await fs.writeFile(path.join(target,relative),source);
 const next=await profile(root,target,plugin),upgradePlan=await patch.plan(target,plugin,next);
 assert.equal(upgradePlan.length,5);await patch.apply(upgradePlan,plugin);
 assert.equal((await patch.plan(target,plugin,await profile(root,target,plugin))).length,0);
 await patch.uninstall(target,plugin);
 for(const [relative,source] of upgraded)assert.equal(await fs.readFile(path.join(target,relative),'utf8'),source);
});
