'use strict';
const fs=require('node:fs/promises'),path=require('node:path'),{pathToFileURL}=require('node:url');
const {mountRenderer}=require('../runtime/renderer.cjs'),{mountTasks}=require('../runtime/tasks.cjs');
const {mountNativeMenu}=require('../runtime/native-menu.cjs');
const {createCheckinFeedback}=require('../runtime/checkin-feedback.cjs');
async function profile(root){
 const pinned=JSON.parse(await fs.readFile(path.join(root,'profiles/cn-3.4.30.json'),'utf8')),url=JSON.stringify(pathToFileURL(path.join(root,'runtime/main.cjs')).href),css=await fs.readFile(path.join(root,'runtime/ui.css'),'utf8');
 const auth='registerListeners(){this.logService.info("[MainICubeAuthManagementService] registerListeners")';
 const entitlement='G.handle(oe.SANDBOX_TO_MAIN_INVOKE_FETCH_CHECKIN_CREDITS_STATUS,()=>this.fetchCheckinCreditsStatus())';
 const edits={'out/main.js':[
  {find:auth,replace:`registerListeners(){import(${url}).then(m=>m.installAuth(this,G)).catch(()=>this.logService.warn("[TraeMultiAccount] Native adapter could not start"));this.logService.info("[MainICubeAuthManagementService] registerListeners")`},
  {find:entitlement,replace:`import(${url}).then(m=>m.installEntitlement(this,p=>this.bootService.getApi(wn.ugApi,p))).catch(()=>{}),${entitlement}`}
 ]};
 for(const [file,ipc,commands,keys,notifications] of [['workbench.desktop.main.js','St','ye','_i','Rt'],['workbench.desktop.main.solo-lite-slim.js','ot','Pe','Jt','di']]){
  const anchor='//# sourceMappingURL=http://trae-cn.local/sourcemaps/stable/2.3.113839/win32/x64/vs\\workbench\\'+file+'.map';
  edits['out/vs/workbench/'+file]=[{find:anchor,replace:`;(${mountRenderer.toString()})({ipc:${ipc},commands:${commands},getIdentity:async()=>(await ${ipc}.invoke(${keys}.SANDBOX_TO_MAIN_INVOKE_GET_USER_INFO))?.userId,css:${JSON.stringify(css)},getNotifications:accessor=>accessor.get(${notifications}),mountNativeMenu:(${mountNativeMenu.toString()}),checkinFeedback:(${createCheckinFeedback.toString()})()});\n${anchor}`}];
 }
 const taskAnchor='let w=v.resolve(ry.rrK);if(!fu.IS_SOLO_LITE_WINDOW)';
 const taskCode=`let w=v.resolve(ry.rrK);try{(${mountTasks.toString()})({legacy:v.resolve(ry.f_d),legacyStore:v.resolve(s3.bJ),running:v.resolve(m$.q),modern:sg,modernEnabled:()=>v.resolve(rK.k.IAiChatApiService).isV2Enabled(),legacyBusy:[iu.eL.Running,iu.eL.Pending,iu.eL.Sending,iu.eL.IntentRecognizing,iu.eL.WorktreeStatusChecking,iu.eL.WorktreeGenerating],modernBusy:[sg.SessionStatus.Pending,sg.SessionStatus.Creating,sg.SessionStatus.Running,sg.SessionStatus.Waiting,sg.SessionStatus.Reverting,sg.SessionStatus.Stopping],legacySessionBusy:[ry.PhW.InProgress,ry.PhW.WaitingForYourResponse].filter(x=>x!==undefined),getCurrentModern:()=>H6.O.getState().currentSessionId,openModern:async id=>{if(!sg.sessionStore.sessionById.get(id))throw Error("LOCAL_SESSION_NOT_LOADED");H6.O.setCurrentSessionId(id)},getIdentity:()=>globalThis.__trmaGetIdentity(),request:r=>globalThis.__trmaRequest(r)})}catch{w.warn("[TraeMultiAccount] Task adapter unavailable; switching disabled")};if(!fu.IS_SOLO_LITE_WINDOW)`;
 edits['node_modules/@byted-icube/ai-modules-chat/dist/index.mjs']=[{find:taskAnchor,replace:taskCode}];
 for(const anchor of ['async chatStream(e){let{sessionId:t}=e;','async sendMessage(e,t){let{timeout:r,requireOkStatus:n,...i}=t??{};','async resumeMessage(e,t){return this.adapter.invoke({service:"chat",method:"resumeMessage",','async sendUserDecision(e,t){let r=await this.adapter.invoke({service:"chat",method:"sendUserDecision",','async resumeChat(e,t){return Object.assign(await this.adapter.subscribe({service:"chat",method:"resumeChat",']){
  const match=/async (\w+)\(([^)]*)\)\{/.exec(anchor),name=match[1],args=match[2];
  const wrapper=`async ${name}(${args}){if(!globalThis.__trmaGuard)throw Error("多账号任务保护尚未就绪，请稍后重试。");return globalThis.__trmaGuard(()=>this.__trmaOriginal_${name}(${args}))}`;
  edits['node_modules/@byted-icube/ai-modules-chat/dist/index.mjs'].push({find:anchor,replace:wrapper+anchor.replace('async '+name+'(','async __trmaOriginal_'+name+'(')});
 }
 return{...pinned,files:pinned.files.map(f=>({...f,edits:edits[f.path]||[]}))};
}
module.exports={profile};
