'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict'),vm=require('node:vm'),path=require('node:path');
test('both native quota parsers accept successful null models without hiding real failures',async()=>{
 const p=await require('../tools/profile.cjs').profile(path.resolve(__dirname,'..'));
 for(const file of ['out/vs/code/node/codebuddyNativeChatWorker/index.js','extensions/genie/out/extension/index.js']){
  const edit=p.files.find(f=>f.path===file)?.edits.find(e=>e.find.includes('Invalid free quota progress response'));
  assert.ok(edit,'quota response adapter must exist for '+file);
  const isRecord=v=>v!==null&&typeof v==='object'&&!Array.isArray(v);
  const context={ay:isRecord,isRecord,gOi:v=>v,parseModelQuotaProgress:v=>v,ed:{}};
  vm.runInNewContext(edit.replace+';this.parse=typeof yOi==="function"?yOi:ed.readModelFreeQuotaResponse;',context);
  const parse=context.parse;
  assert.equal(parse(['a'],{code:0,data:{models:null}}).length,0);
  const returned={model:'b',percent:12,resetAt:2000000000};
  const batches=[parse(['a'],{code:0,data:{models:null}}),parse(['b'],{code:0,data:{models:[returned]}})].flat();
  assert.equal(batches.length,1);assert.equal(batches[0].percent,12);
  for(const response of [{code:401,data:{models:null}},{code:0,data:{}},{code:0,data:{models:{}}},{}])assert.throws(()=>parse(['a'],response),/Invalid free quota/);
 }
});
