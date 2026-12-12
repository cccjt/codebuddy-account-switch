'use strict';
const fs=require('node:fs/promises'),path=require('node:path'),{randomUUID,createHash}=require('node:crypto');
const {Vault,validateSession,atomicWrite}=require('./vault.cjs'),{Controller}=require('./controller.cjs'),{normalizeUsage,runCheckin}=require('./usage.cjs');
const {waitForVerification}=require('./verification.cjs');
const checkinFeedback=require('./checkin-feedback.cjs').createCheckinFeedback();
const root=path.resolve(__dirname,'..'),CHANNEL='vscode:traeMultiAccount:request',EVENT='vscode:traeMultiAccount:event';
let instance,entitlement,endpoint;
function installEntitlement(service,getEndpoint){entitlement=service;endpoint=getEndpoint;instance?.refreshCurrent?.()}
const known=new Set(['NETWORK_ERROR','REQUEST_TIMEOUT','BUSY','SWITCH_IN_PROGRESS','RECOVERY_REQUIRED','TASK_STATE_UNAVAILABLE','ACCOUNT_CHANGED','TARGET_IDENTITY_MISMATCH','CURRENT_ACCOUNT_REQUIRED','ACCOUNT_NOT_FOUND','INVALID_SESSION','ACCOUNT_TYPE_UNSUPPORTED','INVALID_LABEL','RELOGIN_REQUIRED','API_PROTOCOL','API_REJECTED','RUNTIME_UNAVAILABLE','HISTORY_VERIFY_FAILED','INVALID_REQUEST','LOGIN_PENDING','CURRENT_ACCOUNT_REMOVE','LOCAL_SESSION_NOT_LOADED']);
function safeError(e){return known.has(e?.message)?e.message:'OPERATION_FAILED'}
function validSender(auth,e){const w=auth.windowsMainService?.getWindowByWebContents(e.sender);return !!w&&e.senderFrame===e.sender.mainFrame&&!e.sender.isDestroyed()}
async function installAuth(auth,ipcMain){
 if(instance)return;instance={loading:true};
 const {safeStorage}=require('electron');if(!safeStorage.isEncryptionAvailable())throw Error('OS_ENCRYPTION_UNAVAILABLE');
 const profile=createHash('sha256').update(path.resolve(auth.environmentMainService.userDataPath).toLowerCase()).digest('hex').slice(0,20),dir=path.join(root,'data',profile);
 const vault=new Vault(dir,{encrypt:s=>safeStorage.encryptString(s).toString('base64'),decrypt:s=>safeStorage.decryptString(Buffer.from(s,'base64'))});
 const probes=new Map,taskSnapshots=new Map,admissions=new Map,refreshQueued=new Set;let loginPending=false,batchPending=false,accountOperation=Promise.resolve(),observationWrites=Promise.resolve(),notices=[],usageRecords=[],sessions=[];
 try{const d=JSON.parse(await fs.readFile(path.join(dir,'observations.json'),'utf8'));usageRecords=Array.isArray(d.usage)?d.usage:[];sessions=Array.isArray(d.sessions)?d.sessions:[]}catch(e){if(e.code!=='ENOENT')auth.logService.warn('[TraeMultiAccount] Observation file unavailable')}
 const windows=()=>auth.windowsMainService?.getWindows().filter(w=>w.win&&!w.win.isDestroyed())||[];
 const send=(w,value)=>w.win.webContents.send(EVENT,value);
 const broadcast=value=>{for(const w of windows())send(w,value)};
 const saveObservations=()=>{const body=JSON.stringify({version:1,usage:usageRecords.slice(-20000),sessions:sessions.slice(-5000)});const next=observationWrites.then(()=>atomicWrite(path.join(dir,'observations.json'),body));observationWrites=next.catch(()=>{});return next};
 const serial=fn=>{const p=accountOperation.then(fn);accountOperation=p.catch(()=>{});return p};
 async function probe(kind,expected){const list=windows();if(!list.length)throw Error('TASK_STATE_UNAVAILABLE');const initial=list.map(w=>w.win.webContents.id).sort().join(','),id=randomUUID();return new Promise((resolve,reject)=>{const timer=setTimeout(()=>{probes.delete(id);reject(Error('TASK_STATE_UNAVAILABLE'))},12000);probes.set(id,{ids:new Set(list.map(w=>w.win.webContents.id)),results:[],resolve:r=>{clearTimeout(timer);probes.delete(id);if(windows().map(w=>w.win.webContents.id).sort().join(',')!==initial)reject(Error('TASK_STATE_UNAVAILABLE'));else resolve(r)},reject:e=>{clearTimeout(timer);probes.delete(id);reject(e)}});for(const w of list)send(w,{type:kind,id,expected})})}
 async function refresh(s){
  validateSession(s);if(s.expiredAt&&Date.parse(s.expiredAt)>Date.now()+5*60*1000)return s;
  if(!s.refreshToken)throw Error('RELOGIN_REQUIRED');const provider=await auth.oauthProvider.getOauthProviderByUserInfo(s);if(!provider?.refreshToken)throw Error('RELOGIN_REQUIRED');
  // The vendor provider checks its context identity. Use an isolated provider view,
  // never temporarily replace the application's current user to refresh an inactive account.
  const isolated=Object.assign(Object.create(Object.getPrototypeOf(provider)),provider,{userContext:{userInfo:s},_refreshTokenPromises:new Map,_refreshUserInfoPromises:new Map,_checkTokenPromises:new Map});
  const next=await isolated.refreshToken(s.refreshToken,s);if(validateSession(next)!==s.userId)throw Error('TARGET_IDENTITY_MISMATCH');return next;
 }
 async function activate(s){validateSession(s);auth.tokenManager.cancelPendingRefresh();auth.userContext.setUserInfo(s);await auth.userInfoUpdatePromise;if(auth.userContext.userInfo?.userId!==s.userId)throw Error('ACCOUNT_CHANGED')}
 const c=new Controller(vault,{capture:async()=>auth.userContext.userInfo,refresh:s=>serial(()=>refresh(s)),activate,
  freeze:async()=>{const reports=await probe('freeze'),live=new Set(windows().map(w=>w.win.webContents.id));for(const [id,owner]of admissions)if(!live.has(owner))admissions.delete(id);if(admissions.size)throw Error('BUSY');return reports},release:async()=>broadcast({type:'release'}),verify:async s=>{
   try{await waitForVerification(()=>probe('verify',s.userId),s.userId)}
   catch(e){auth.logService.warn('[TraeMultiAccount] Switch verification failed',safeError(e),JSON.stringify(e.verification||[]));throw e}
  }},dir);
 await c.init();await c.capture().catch(()=>{});
 const listener=auth.onDidChangeUserInfo(s=>{if(s){try{void vault.upsert(s).then(()=>{broadcast({type:'changed'});queueUsage(s.userId)}).catch(()=>{})}catch{}}else broadcast({type:'changed'})});
 async function prepared(id){const s=await vault.get(id),next=await refresh(s);await vault.upsert(next);return next}
 async function usageFor(s){if(!entitlement)throw Error('RUNTIME_UNAVAILABLE');const raw=await entitlement._postApi('/trae/api/v2/pay/ide_user_ent_usage',{require_usage:true,req_source:1},entitlement._buildRequestConfig(s.token),{retry:0});const usage=normalizeUsage(raw);await vault.mark(s.userId,{usage},s.token);broadcast({type:'changed'});return usage}
 function queueUsage(id){if(!id||refreshQueued.has(id))return;refreshQueued.add(id);void serial(async()=>{try{await usageFor(await prepared(id))}finally{refreshQueued.delete(id)}}).catch(()=>{})}
 async function checkinFor(id){return serial(async()=>{
  const s=await prepared(id);if(!entitlement||!endpoint)throw Error('RUNTIME_UNAVAILABLE');
  const request=async route=>{
   const cfg=entitlement._buildRequestConfig(s.token);entitlement._applyUgDeviceHeaders(cfg.headers);
   let r;try{r=await entitlement.iCubeBaseTTNetService.fetchWithHeaders({url:await endpoint('/trae/api/v2/ug/checkin_credits/'+route),method:'POST',data:{req_source:1},timeout:30000,retry:0,...cfg})}
   catch(e){throw Error(/timeout|timed.?out|ETIMEDOUT/i.test(String(e?.name)+' '+String(e?.code)+' '+String(e?.message))?'REQUEST_TIMEOUT':'NETWORK_ERROR')}
   if(r.status!==200){const e=Error(r.status===401?'RELOGIN_REQUIRED':r.status===0?'NETWORK_ERROR':'API_REJECTED');if(Number.isInteger(r.status)&&r.status>=100&&r.status<=599)e.httpStatus=r.status;throw e}
   return r.data;
  };
  const result=await runCheckin({status:()=>request('status'),claim:()=>request('claim'),refresh:()=>usageFor(s)});
  const {usage,...checkin}=result;await vault.mark(id,{checkin},s.token);
  if(result.state==='claimed'){
   const account=(await vault.list()).find(a=>a.id===id);
   notices.push({id:randomUUID(),text:checkinFeedback.label(account)+'：'+checkinFeedback.detail(checkin)});
   broadcast({type:'notice',text:notices.at(-1).text});notices=notices.slice(-20);
  }
  return checkin;
 })}
 async function state(){const current=auth.userContext.userInfo,live=new Set(windows().map(w=>w.win.webContents.id));for(const id of taskSnapshots.keys())if(!live.has(id))taskSnapshots.delete(id);return{version:'0.2.0',currentId:current?.userId||null,accounts:await vault.list(),phase:c.phase,loginPending,batchPending,busy:[...taskSnapshots.values()].some(x=>x.busy),sessions,usageRecords,dataDir:dir}}
 async function add(e){if(loginPending||c.phase!=='idle')throw Error('LOGIN_PENDING');loginPending=true;broadcast({type:'changed'});try{const provider=await auth.oauthProvider.getOauthProvider('trae');if(!provider||auth.loginWindowService.hasPendingLogin)throw Error('LOGIN_PENDING');const config=await provider.getAccountUrl({loginScope:'trae'});const w=auth.windowsMainService.getWindowByWebContents(e.sender);const s=await auth.oauthProvider.loginService.login({...config,provider:'marscode',loginScope:'trae',windowId:w?.id,requestId:randomUUID()});validateSession(s);await vault.upsert(s);return{added:true}}finally{loginPending=false;broadcast({type:'changed'})}}
 async function dispatch(e,r){
  if(!r||typeof r.op!=='string')throw Error('INVALID_REQUEST');
  if(r.op==='admit'){if(c.phase!=='idle')throw Error('SWITCH_IN_PROGRESS');const lease=randomUUID();admissions.set(lease,e.sender.id);return lease}
  if(r.op==='releaseAdmission'){if(admissions.get(r.lease)!==e.sender.id)throw Error('INVALID_REQUEST');admissions.delete(r.lease);return true}
  if(r.op==='report'){const p=probes.get(r.probeId);if(!p||!p.ids.delete(e.sender.id))throw Error('INVALID_REQUEST');const value=r.value;if(!value||typeof value.busy!=='boolean'||typeof value.ready!=='boolean'){p.reject(Error('TASK_STATE_UNAVAILABLE'));return}taskSnapshots.set(e.sender.id,value);p.results.push(value);if(!p.ids.size)p.resolve(p.results);return true}
  if(r.op==='state')return state();
  if(r.op==='openSession'){
   if(c.phase!=='idle')throw Error('SWITCH_IN_PROGRESS');const record=sessions.find(s=>s.id===r.id),w=windows().find(w=>w.win.webContents.id===record?.windowId);if(!w)throw Error('LOCAL_SESSION_NOT_LOADED');const id=randomUUID();
   const results=await new Promise((resolve,reject)=>{const timer=setTimeout(()=>{probes.delete(id);reject(Error('TASK_STATE_UNAVAILABLE'))},12000);probes.set(id,{ids:new Set([w.win.webContents.id]),results:[],resolve:r=>{clearTimeout(timer);probes.delete(id);resolve(r)},reject:e=>{clearTimeout(timer);probes.delete(id);reject(e)}});send(w,{type:'openSession',id,sessionId:r.id})});
   if(!results[0]?.opened)throw Error('LOCAL_SESSION_NOT_LOADED');w.win.show();w.win.focus();return true;
  }
  if(r.op==='taskStatus'){if(typeof r.busy!=='boolean'||typeof r.ready!=='boolean')throw Error('INVALID_REQUEST');taskSnapshots.set(e.sender.id,{busy:r.busy,ready:r.ready});broadcast({type:'changed'});return true}
  if(r.op==='capture'){await c.capture();return state()}
  if(r.op==='switch'){if(loginPending||batchPending)throw Error('LOGIN_PENDING');try{await c.switchTo(r.id);return await state()}finally{broadcast({type:'changed'})}}
  if(r.op==='recover'){try{await c.recover();return await state()}finally{broadcast({type:'changed'})}}
  if(r.op==='add')return add(e);
  if(r.op==='cancelLogin'){auth.oauthProvider.loginService.cancelLogin();return true}
  if(r.op==='rename'){await vault.rename(r.id,r.label);return state()}
  if(r.op==='remove'){if(r.id===auth.userContext.userInfo?.userId)throw Error('CURRENT_ACCOUNT_REMOVE');if(c.phase!=='idle'||batchPending||loginPending)throw Error('SWITCH_IN_PROGRESS');await vault.remove(r.id);return state()}
  if(r.op==='usage'){return serial(async()=>usageFor(await prepared(r.id)))}
  if(r.op==='checkinAll'){
   if(batchPending||loginPending||c.phase!=='idle')throw Error('SWITCH_IN_PROGRESS');
   batchPending=true;const results=[];
   try{for(const a of await vault.list()){
    try{results.push({id:a.id,...await checkinFor(a.id)})}
    catch(error){
     const checkin={state:'failed',error:safeError(error),at:Date.now(),balanceUpdated:false};
     if(Number.isFinite(error?.businessCode))checkin.businessCode=error.businessCode;
     if(Number.isInteger(error?.httpStatus)&&error.httpStatus>=100&&error.httpStatus<=599)checkin.httpStatus=error.httpStatus;
     await vault.mark(a.id,{checkin}).catch(()=>{});results.push({id:a.id,...checkin});
    }
   }}finally{batchPending=false;broadcast({type:'changed'})}
   return results;
  }
  if(r.op==='observe'){
   if(!Array.isArray(r.sessions)||r.sessions.length>5000||!(await vault.list()).some(a=>a.id===r.identity))throw Error('INVALID_REQUEST');
   for(const s of r.sessions){if(typeof s.id!=='string'||s.id.length>256)continue;const i=sessions.findIndex(x=>x.id===s.id),previous=sessions[i];const record={id:s.id,title:typeof s.title==='string'?s.title.slice(0,160):'任务',status:String(s.status||''),accountId:previous?.accountId||r.identity,at:Date.now(),windowId:e.sender.id};if(i<0)sessions.push(record);else sessions[i]=record}
   for(const u of (Array.isArray(r.usage)?r.usage:[]).slice(0,1000)){if(typeof u.id!=='string'||u.id.length>256||typeof u.sessionId!=='string')continue;const n=x=>typeof x==='number'&&Number.isFinite(x)&&x>=0?x:null;const record={id:u.id,sessionId:u.sessionId,accountId:r.identity,model:String(u.model||'未标记模型').slice(0,120),input:n(u.input),output:n(u.output),total:n(u.total),credit:n(u.credit),at:Number.isFinite(u.at)?u.at:Date.now()};const index=usageRecords.findIndex(x=>x.accountId===record.accountId&&x.id===record.id);if(index<0)usageRecords.push(record);else usageRecords[index]=record}
   await saveObservations();broadcast({type:'changed'});if(r.completed)queueUsage(r.identity);return true;
  }
  throw Error('INVALID_REQUEST');
 }
 ipcMain.handle(CHANNEL,async(e,r)=>{if(!validSender(auth,e))return{ok:false,error:'INVALID_REQUEST'};try{return{ok:true,value:await dispatch(e,r)}}catch(error){return{ok:false,error:safeError(error)}}});
 instance={auth,vault,c,listener,state,refreshCurrent:()=>queueUsage(auth.userContext.userInfo?.userId)};if(entitlement)instance.refreshCurrent();
}
module.exports={installAuth,installEntitlement,validSender,safeError};
