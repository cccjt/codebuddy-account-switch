'use strict';
const fs=require('node:fs/promises'),path=require('node:path'),{pathToFileURL}=require('node:url');
const {mountRenderer}=require('../runtime/renderer.cjs'),{mountTasks}=require('../runtime/tasks.cjs');
const {mountNativeMenu}=require('../runtime/native-menu.cjs'),{createCheckinFeedback}=require('../runtime/checkin-feedback.cjs');
const {originalSources,hash}=require('./patch.cjs'),{discoverMain,discoverWorkbench,discoverTasks,once}=require('./discovery.cjs');
const DEFAULT_APP='D:/soft/ide/Trae CN/resources/app';
const FILES=['out/main.js','out/vs/workbench/workbench.desktop.main.js','out/vs/workbench/workbench.desktop.main.solo-lite-slim.js','node_modules/@byted-icube/ai-modules-chat/dist/index.mjs','product.json'];
async function profile(root,app=DEFAULT_APP,storage=root){
 const sources=await originalSources(app,storage,FILES),product=JSON.parse(sources.get('product.json'));
 if(product.applicationName!=='trae-cn')throw Error('UNSUPPORTED_PRODUCT');
 const url=JSON.stringify(pathToFileURL(path.join(root,'runtime/main.cjs')).href),css=await fs.readFile(path.join(root,'runtime/ui.css'),'utf8');
 const main=discoverMain(sources.get(FILES[0])),edits={};
 edits[FILES[0]]=[
  {find:main.authAnchor,replace:`registerListeners(){import(${url}).then(m=>m.installAuth(this,${main.ipc})).catch(()=>this.logService.warn("[TraeMultiAccount] Native adapter could not start"));this.logService.info("[MainICubeAuthManagementService] registerListeners")`},
  {find:main.entitlementAnchor,replace:`import(${url}).then(m=>m.installEntitlement(this,p=>this.bootService.getApi(${main.ug}.ugApi,p))).catch(()=>{}),${main.entitlementAnchor}`}
 ];
 for(const file of FILES.slice(1,3)){
  const {ipc,keys,commands,notifications,anchor}=discoverWorkbench(sources.get(file));
  edits[file]=[{find:anchor,replace:`;(${mountRenderer.toString()})({ipc:${ipc},commands:${commands},getIdentity:async()=>(await ${ipc}.invoke(${keys}.SANDBOX_TO_MAIN_INVOKE_GET_USER_INFO))?.userId,css:${JSON.stringify(css)},getNotifications:accessor=>accessor.get(${notifications}),mountNativeMenu:(${mountNativeMenu.toString()}),checkinFeedback:(${createCheckinFeedback.toString()})()});\n${anchor}`}];
 }
 const source=sources.get(FILES[3]),t=discoverTasks(source),resolve=expr=>`${t.container}.resolve(${expr})`;
 const code=`try{(${mountTasks.toString()})({legacy:${resolve(t.legacy)},legacyStore:${resolve(t.store)},running:${resolve(t.running)},modern:${t.modern},modernEnabled:()=>${resolve(t.api)}.isV2Enabled(),legacyBusy:[${['Running','Pending','Sending','IntentRecognizing','WorktreeStatusChecking','WorktreeGenerating'].map(x=>t.legacyBusy+'.'+x)}],modernBusy:[${['Pending','Creating','Running','Waiting','Reverting','Stopping'].map(x=>t.modern+'.SessionStatus.'+x)}],legacySessionBusy:[${t.legacyStatus}.InProgress,${t.legacyStatus}.WaitingForYourResponse].filter(x=>x!==undefined),getCurrentModern:()=>${t.current}.getState().currentSessionId,openModern:async id=>{if(!${t.modern}.sessionStore.sessionById.get(id))throw Error("LOCAL_SESSION_NOT_LOADED");${t.current}.setCurrentSessionId(id)},getIdentity:()=>globalThis.__trmaGetIdentity(),request:r=>globalThis.__trmaRequest(r)})}catch{${t.logger}.warn("[TraeMultiAccount] Task adapter unavailable; switching disabled")};`;
 const split=t.anchor.indexOf(';')+1;
 edits[FILES[3]]=[{find:t.anchor,replace:t.anchor.slice(0,split)+code+t.anchor.slice(split)}];
 const id='[A-Za-z_$][\\w$]*';
 for(const [name,body] of [
  ['chatStream','let\\{sessionId:'+id+'\\}='],
  ['sendMessage','let\\{timeout:'+id+',requireOkStatus:'+id+',\\.\\.\\.'+id+'\\}='],
  ['resumeMessage','return this\\.adapter\\.invoke\\(\\{service:"chat",method:"resumeMessage",'],
  ['sendUserDecision','let '+id+'=await this\\.adapter\\.invoke\\(\\{service:"chat",method:"sendUserDecision",'],
  ['resumeChat','return Object\\.assign\\(await this\\.adapter\\.subscribe\\(\\{service:"chat",method:"resumeChat",']
 ]){
  const match=once(source,`async ${name}\\((${id}(?:,${id})*)\\)\\{${body}`,'tasks.guard.'+name),args=match[1];
  const wrapper=`async ${name}(${args}){if(!globalThis.__trmaGuard)throw Error("多账号任务保护尚未就绪，请稍后重试。");return globalThis.__trmaGuard(()=>this.__trmaOriginal_${name}(${args}))}`;
  edits[FILES[3]].push({find:match[0],replace:wrapper+match[0].replace('async '+name+'(','async __trmaOriginal_'+name+'(')});
 }
 return{product:product.nameShort,version:product.appVersion,build:product.tronBuildVersion,commit:product.commit,files:FILES.map(file=>({path:file,sha256:hash(sources.get(file)),edits:edits[file]||[],...(file==='product.json'?{checksumTargets:FILES.slice(1,3)}:{})}))};
}
module.exports={profile,FILES,DEFAULT_APP};
