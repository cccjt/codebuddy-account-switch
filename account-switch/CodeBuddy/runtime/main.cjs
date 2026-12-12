'use strict';
const fs=require('node:fs/promises');const path=require('node:path');const os=require('node:os');const {randomUUID}=require('node:crypto');
const {Vault,validateSession}=require('./vault.cjs');const {Coordinator}=require('./coordinator.cjs');const {Catalog}=require('./catalog.cjs');
const {Insights,todayCredit}=require('./insights.cjs');
const {BatchCheckin,createCheckinApi,scheduleDaily}=require('./checkin.cjs');
const {accountDirectory}=require('./profile-storage.cjs');
const pluginRoot=path.resolve(__dirname,'..'),dataDir=path.join(pluginRoot,'data'),lockPath=path.join(dataDir,'switch.lock');
const handled=Symbol.for('codebuddy.multiAccount.installed');
function safeError(error){const code=String(error?.message||'');const known=['BUSY','SWITCH_IN_PROGRESS','RECOVERY_REQUIRED','LOCAL_HISTORY_MISSING','REMOTE_HISTORY_UNSUPPORTED','HISTORY_PROVIDER_UNSUPPORTED','ENTERPRISE_ACCOUNT_UNSUPPORTED','ACCOUNT_NOT_FOUND','ACCOUNT_NOT_ENROLLED','HISTORY_OWNER_CONFLICT','HISTORY_CHANGED_DURING_SWITCH','HISTORY_VERIFY_FAILED','RUNTIME_UNAVAILABLE','RELOGIN_REQUIRED','LOGIN_CANCELLED','TARGET_IDENTITY_MISMATCH','CURRENT_ACCOUNT_REQUIRED','INVALID_LABEL','INVALID_REQUEST'];return known.find(k=>code.includes(k))||'OPERATION_FAILED';}
async function install({auth,host,ipcMain,reconfigure,getDeviceHeaders,openManager}) {
 if(host[handled])return;host[handled]=true;
 await fs.mkdir(dataDir,{recursive:true});await auth.initialized;
 const vault=new Vault(accountDirectory(dataDir,host.environmentMainService?.userDataPath),auth.encryptionService),catalog=new Catalog(host.codeBuddySessionService,path.join(process.env.CODEBUDDY_CONFIG_DIR||path.join(os.homedir(),'.codebuddy'),'projects'),dataDir);
 const insights=new Insights(host.codeBuddySessionService,catalog.projects,dataDir);
 const checkinNotices=[],consumedNotices=new Set();
 const consumeNotice=result=>{if(!result||consumedNotices.has(result.id))return null;consumedNotices.add(result.id);if(consumedNotices.size>128)consumedNotices.delete(consumedNotices.values().next().value);const index=checkinNotices.findIndex(n=>n.id===result.id);if(index>=0)checkinNotices.splice(index,1);return result};
 const checkins=new BatchCheckin({vault,api:createCheckinApi(auth.apiClient,{getDeviceHeaders}),onBalance:(id,usage)=>insights.balance(id,usage),onComplete:result=>{if(result.claimed){checkinNotices.push(result);if(checkinNotices.length>32)checkinNotices.shift()}}});
 const kickCheckin=()=>{checkins.run().catch(()=>host.logService.warn('[MultiAccount] Batch checkin could not finish; account data retained'))};
 let phase='idle',loginAbort,refreshing=false,selected=[];
 const localSpend=new Map();
 const refreshSpend=async id=>{const before=localSpend.get(id)||0;let credit=before;try{credit=await todayCredit(dataDir,catalog.projects,id)}catch{}localSpend.set(id,credit);if(credit!==before)checkinNotices.push({id:'refresh-'+randomUUID(),refresh:true});if(checkinNotices.length>32)checkinNotices.shift()};
 const runtimes=()=>[...(host.nativeChatWindows?.all()??[])];
 async function statusOf(runtime){if(!runtime.service.started)return{busy:false,ready:true};const s=await runtime.service.request('cbma.status',{},10000);if(!s||s.adapter!==1||!s.ready)throw Error('RUNTIME_UNAVAILABLE');return s;}
 async function checkIdle(){
  if(!host.codeBuddySessionService||!host.nativeChatWindows)throw Error('RUNTIME_UNAVAILABLE');
  for(const entry of host.codeBuddySessionService._runtimeOverlay.entries.values())if(['Working','Planning','Awaiting'].includes(entry.status))throw Error('BUSY');
  const all=runtimes();
  for(const runtime of all){if(host.nativeChatWindowAuthority(runtime.primarySurfaceId))throw Error('REMOTE_HISTORY_UNSUPPORTED');const s=await statusOf(runtime);if(s.busy)throw Error('BUSY');}
 }
 async function activate(session){
  validateSession(session);clearTimeout(auth.refreshTimer);await auth.refreshInFlight;clearTimeout(auth.refreshTimer);
  session=await vault.get(session.account.uid);
  await auth.storeSession(session);auth.currentSession=session;
  auth.apiClient.rememberEnterpriseId(session.account.enterpriseId);
  auth._onDidChangeSession.fire(session);auth.refreshFailureRetryCount=0;auth.scheduleRefresh();
 }
 async function saveCurrent(){const s=await auth.getCurrentSessionAsync();if(s?.account?.uid&&!s.account.enterpriseId)await vault.upsert(s);return s;}
 async function refreshOne(id){
  const original=await vault.get(id);validateSession(original);
  if(original.account.uid===auth.getCurrentSession()?.account?.uid){await auth.refreshSessionNow();return saveCurrent();}
  try{const fresh=await auth.authProvider.refreshSession(original,{});validateSession(fresh);if(fresh.account.uid!==id)throw Error('TARGET_IDENTITY_MISMATCH');await vault.upsert(fresh);kickCheckin();return fresh}
  catch{await vault.mark(id,{needsLogin:true});throw Error('RELOGIN_REQUIRED')}
 }
 const coordinator=new Coordinator({
  acquire:async()=>{if(loginAbort||refreshing)throw Error('SWITCH_IN_PROGRESS');let h;try{h=await fs.open(lockPath,'wx',0o600)}catch(e){if(e.code==='EEXIST')throw Error('RECOVERY_REQUIRED');throw e}const token=randomUUID();await h.writeFile(JSON.stringify({token,pid:process.pid,createdAt:Date.now()}));await h.close();phase='checking';return token},
  release:async token=>{const lock=JSON.parse(await fs.readFile(lockPath,'utf8'));if(lock.token!==token)throw Error('RECOVERY_REQUIRED');await fs.rm(lockPath);phase='idle'},
  assertIdle:checkIdle,
  capture:async()=>{const s=await saveCurrent();if(!s)throw Error('CURRENT_ACCOUNT_REQUIRED');validateSession(s);selected=[];for(const r of runtimes()){const s=await statusOf(r);if(s.currentConversationId){selected.push({runtime:r,id:s.currentConversationId});host.nativeChatStateOf(r.primarySurfaceId).preferredConversationId=s.currentConversationId}}return s},
  prepare:async id=>{phase='refreshing';return refreshOne(id)},
  prepareHistory:async(before,target)=>{phase='preparing-history';return catalog.prepare((await vault.list()).map(a=>a.id),before.account.uid,target.account.uid)},
  applyHistory:async j=>{await catalog.apply(j);const skipped=new Set((j.skipped||[]).map(r=>r.id));for(const item of selected)if(skipped.has(item.id))host.nativeChatStateOf(item.runtime.primarySurfaceId).preferredConversationId=undefined},
  restoreHistory:async j=>{await catalog.restore(j);for(const item of selected)host.nativeChatStateOf(item.runtime.primarySurfaceId).preferredConversationId=item.id},activate,
  reconfigure:async()=>{phase='binding';await reconfigure();},
  verify:async(target,j)=>{await catalog.verify(j);for(const r of runtimes()){const s=await statusOf(r);if(r.service.started&&s.accountId!==target.account.uid)throw Error('TARGET_IDENTITY_MISMATCH')}for(const item of selected){if(j.skipped?.some(r=>r.id===item.id))continue;const result=await item.runtime.service.request('cbma.resume',{conversationId:item.id},60000);if(!result?.restored||result.accountId!==target.account.uid)throw Error('HISTORY_VERIFY_FAILED')}},
  finish:(j,ok)=>catalog.finish(j,ok)
 });
 async function state(){
  const current=await auth.getCurrentSessionAsync();let busy=true,reason;
  try{await checkIdle();busy=false}catch(e){reason=safeError(e)}
  const recovery=await fs.access(lockPath).then(()=>!coordinator.running,()=>false);
  return{adapter:1,phase,currentId:current?.account?.uid,accounts:await vault.list(),busy,reason,recovery,loginPending:!!loginAbort,sharedHistory:true,checkinRunning:checkins.running};
 }
 async function add(){
  if(coordinator.running||loginAbort||refreshing)throw Error('SWITCH_IN_PROGRESS');
  await saveCurrent();loginAbort=new AbortController();const timer=setTimeout(()=>loginAbort?.abort(),300000);
  try{const s=await auth.authProvider.createSession({abortController:loginAbort,traceSpan:{}},()=>{});if(loginAbort.signal.aborted)throw Error('LOGIN_CANCELLED');validateSession(s);await vault.upsert(s);kickCheckin();return await state()}
  finally{clearTimeout(timer);loginAbort=undefined;auth.apiClient.rememberEnterpriseId(auth.getCurrentSession()?.account?.enterpriseId)}
 }
 async function recover(){
  if(coordinator.running||loginAbort||refreshing)throw Error('SWITCH_IN_PROGRESS');
  await checkIdle();
  let j;try{j=JSON.parse(await fs.readFile(path.join(dataDir,'switch-journal.json'),'utf8'))}catch(e){if(e.code!=='ENOENT')throw e}
  if(j){if(j.version!==1||!Array.isArray(j.rows))throw Error('RECOVERY_REQUIRED');await catalog.restore(j);await activate(await vault.get(j.from));await reconfigure();await catalog.finish(j,false)}
  await fs.rm(lockPath,{force:true});phase='idle';return state();
 }
 async function dispatch(request){
  if(!request||typeof request!=='object'||Array.isArray(request))throw Error('INVALID_REQUEST');
  const id=request.id;if(id!==undefined&&(typeof id!=='string'||id.length>256))throw Error('INVALID_REQUEST');
  switch(request.op){
   case'state':return state();
   case'openManager':if(typeof openManager!=='function')throw Error('RUNTIME_UNAVAILABLE');return openManager();
   case'accountStatus':{const accounts=await vault.list(),current=auth.getCurrentSession(),id=current?.account?.uid;const adjust=a=>{const spend=localSpend.get(a.id)||0;if(!spend)return a;const raw=a.usage?.usageLeft,n=typeof raw==='number'||typeof raw==='string'&&raw.trim()!==''?Number(raw):NaN;if(!Number.isFinite(n))return a;return{...a,usage:{...a.usage,usageLeft:Math.max(0,n-spend)}}};return{currentId:id,accounts:id?[adjust(accounts.find(a=>a.id===id)||{id,name:current.account.nickname||'当前账号'})]:[]}}
   case'capture':await saveCurrent();kickCheckin();return state();
   case'checkinAll':{const result=await checkins.run({force:true});return{...await state(),checkinResult:consumeNotice(result)}}
   case'checkinNotice':return consumeNotice(checkinNotices[0]);
   case'settle':if(typeof id==='string')await refreshSpend(id);return state();
   case'export':return vault.exportEncrypted();
   case'import':if(coordinator.running||refreshing||loginAbort)throw Error('SWITCH_IN_PROGRESS');await vault.importEncrypted(request.ciphertext);kickCheckin();return state();
   case'add':return add();
   case'cancelLogin':loginAbort?.abort();return state();
   case'switch':await coordinator.switchTo(id);return state();
   case'insights':{const days=[0,1,7,30,365].includes(request.days)?request.days:30,account=typeof request.account==='string'?request.account:'all';return insights.report((await vault.list()).map(a=>a.id),{days,account})}
   case'openConversation':{if(coordinator.running||loginAbort||refreshing)throw Error('SWITCH_IN_PROGRESS');await checkIdle();if(await fs.access(lockPath).then(()=>true,()=>false))throw Error('RECOVERY_REQUIRED');let task=await insights.resolve(id,(await vault.list()).map(a=>a.id));if(task.owner!==auth.getCurrentSession()?.account?.uid){await coordinator.switchTo(task.owner)}await checkIdle();task=await insights.resolve(id,(await vault.list()).map(a=>a.id));if(task.owner!==auth.getCurrentSession()?.account?.uid)throw Error('HISTORY_OWNER_CONFLICT');return{id:task.id}}
   case'recover':return recover();
   case'rename':await vault.rename(id,request.label);return state();
   case'remove':if(coordinator.running||loginAbort||refreshing)throw Error('SWITCH_IN_PROGRESS');if(auth.getCurrentSession()?.account?.uid===id)throw Error('CURRENT_ACCOUNT_REQUIRED');await vault.remove(id);return state();
   case'usage':{if(coordinator.running||loginAbort||refreshing)throw Error('SWITCH_IN_PROGRESS');refreshing=true;try{const s=await refreshOne(id),usage=await auth.apiClient.getAccountUsage(s.auth,s.account);if(!usage)throw Error('OPERATION_FAILED');await vault.mark(id,{usage});await insights.balance(id,usage);return state()}finally{refreshing=false}}
   default:throw Error('INVALID_REQUEST');
  }
 }
 ipcMain.handle('vscode:cbMultiAccount:request',async(event,request)=>{
  const win=host.windowsMainService?.getWindowByWebContents(event.sender);
  if(!win||event.senderFrame!==event.sender.mainFrame)throw Error('UNTRUSTED_ORIGIN');
  try{return{ok:true,value:await dispatch(request)}}catch(error){return{ok:false,error:safeError(error)}}
 });
 auth.onDidChangeSession(s=>{if(s?.account?.uid&&!s.account.enterpriseId)vault.upsert(s).then(kickCheckin).catch(()=>host.logService.warn('[MultiAccount] Could not save account'))});
 for(const name of ['login','logout','switchAccount']){const original=auth[name].bind(auth);auth[name]=(...args)=>{if(coordinator.running)throw Error('SWITCH_IN_PROGRESS');return original(...args)}}
 await saveCurrent();
 kickCheckin();
 const {powerMonitor,app}=require('electron');
 const stopCheckinSchedule=scheduleDaily(kickCheckin,{powerMonitor});app?.once('will-quit',stopCheckinSchedule);
 const timer=setInterval(async()=>{if(refreshing||coordinator.running||loginAbort||await fs.access(lockPath).then(()=>true,()=>false))return;refreshing=true;try{for(const a of await vault.list()){if(a.needsLogin||a.id===auth.getCurrentSession()?.account?.uid)continue;if(!a.expiresAt||a.expiresAt<Date.now()+600000)await refreshOne(a.id).catch(()=>{})}}finally{refreshing=false}},300000);timer.unref();
 host.logService.info('[MultiAccount] Adapter loaded; tokens remain in encrypted local storage');
 return{state,dispatch};
}
module.exports={install,safeError,openManager:require('./manage-window.cjs').openManager};
