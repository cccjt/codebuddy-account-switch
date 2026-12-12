'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs/promises'),path=require('node:path');
const {readWorkbenchQuota}=require('../runtime/workbench-quota.cjs'),{readCurrentQuota}=require('../runtime/quota.cjs');
function setup(){
 let context={conversationId:'task-a',identity:'a',visible:true},account={uid:'a',nickname:'测试账号'},id='hy3',queries=[];
 const snapshot=()=>({options:[{id:'hy3',name:'Hy4 flash'},{id:'deepseek',name:'DeepSeek'}],selection:{modelId:id,autoMode:false}});
 const channel={getAccountSnapshot:()=>account,callConversationMethod:async request=>{queries.push(request);return snapshot()},getDraftModelSelection:async(cwd,mode)=>{queries.push({cwd,mode});return snapshot()},getModelFreeQuota:async ids=>{queries.push(ids);return{items:[{model:'hy3',percent:25,resetAt:Date.now()/1000+3600}],local:[{id:'hy3',total:100,calls:1,credit:2,status:'learning'}]}}};
 return{channel,queries,context:()=>context,setContext:c=>context=c,setAccount:a=>account=a,setModel:v=>id=v,read:()=>readWorkbenchQuota({channel,getContext:()=>context,readQuota:readCurrentQuota})};
}
test('workbench quota reads the selected task model and retains official plus local data',async()=>{const s=setup(),data=await s.read();assert.equal(data.activeModelId,'hy3');assert.equal(data.result.local[0].credit,2);assert.equal(data.result.items[0].percent,25);assert.equal(s.queries[0].conversationId,'task-a');assert.ok(s.queries[1].includes('__cbma_local_quota_v1__'))});
test('workbench new task reads the selected workspace draft model',async()=>{const s=setup();s.setContext({cwd:'D:/workspace',mode:'standard'});await s.read();assert.deepEqual(s.queries[0],{cwd:'D:/workspace',mode:'standard'})});
test('workbench quota discards responses if the active conversation changes',async()=>{const s=setup(),original=s.channel.getModelFreeQuota;s.channel.getModelFreeQuota=async ids=>{s.setContext({conversationId:'task-b',identity:'a'});return original(ids)};await assert.rejects(s.read(),/QUOTA_MODEL_CHANGED/)});
test('workbench quota discards responses if the selected model changes during the request',async()=>{const s=setup(),original=s.channel.getModelFreeQuota;s.channel.getModelFreeQuota=async ids=>{s.setModel('deepseek');return original(ids)};await assert.rejects(s.read(),/QUOTA_MODEL_CHANGED/)});
test('workbench quota never shows an earlier account result after account replacement',async()=>{const s=setup(),original=s.channel.getModelFreeQuota;s.channel.getModelFreeQuota=async ids=>{s.setAccount({uid:'b',nickname:'另一个账号'});return original(ids)};await assert.rejects(s.read(),/QUOTA_ACCOUNT_CHANGED/)});
test('workbench quota hooks match the exact vendor widget and remain optional outside desktop',async()=>{
 const profile=await require('../tools/profile.cjs').profile(path.resolve(__dirname,'..')),file=profile.files.find(f=>f.path==='out/codebuddy/agents/chunks/widget.js');assert.ok(file);
 let bytes=await fs.readFile('D:/soft/ide/CodeBuddy CN/resources/app/'+file.path,'utf8');if(require('../tools/patch.cjs').hash(bytes)!==file.sha256)bytes=await fs.readFile('D:/soft/ide/plugin/account-switch/CodeBuddy/backups/'+file.sha256+'.original','utf8');
 for(const edit of file.edits)assert.equal(bytes.split(edit.find).length,2);
 assert.ok(file.edits[0].replace.includes('t?.__cbmaQuotaMount?.'));assert.ok(bytes.includes('M=I.kind==="conversation"?I.conversationId:void 0'));assert.ok(bytes.includes('getModelFreeQuota'));
});
