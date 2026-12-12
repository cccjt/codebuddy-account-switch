'use strict';
// Serialized into the vendor UI bootstrap. Only metadata leaves native stores.
function mountTasks({legacy,legacyStore,running,modern,modernEnabled,legacyBusy,modernBusy,legacySessionBusy,getCurrentModern,openModern,getIdentity,request}){
 const previous=globalThis.__trmaTasks;if(previous)return previous;
 let frozen=false,snapshot=null;const streams=new Map,disposables=[];
 const sessions=()=>modernEnabled()?modern.sessionStore.allSessions.get():legacyStore.getState().sessions||[];
 function read(){
  const isModern=modernEnabled(),ready=!isModern||modern._isStoresInitialized();
  const list=ready?sessions():[];
  const busy=Object.values(running.getState().runningStatusMap||{}).some(x=>legacyBusy.includes(x))||list.some(s=>isModern?(modernBusy.includes(s.status)||modern.streamDomainService.isStreaming(s.sessionId)):legacySessionBusy.includes(s.status));
  return{ready,busy,sessions:list.map(s=>({id:s.sessionId,title:s.name||s.title||'任务',status:s.status})),currentId:isModern?getCurrentModern():legacy.getCurrentSession()?.sessionId};
 }
 function admission(){if(frozen)throw Error('账号正在切换，请稍后再提交任务。')}
 async function observe(completed=false,usage=[],identity){try{const current=read();await request({op:'observe',identity:identity||await getIdentity(),sessions:current.sessions,completed,usage})}catch{}}
 const api={read,admission,async freeze(){frozen=true;globalThis.__trmaGate=true;const current=read();if(!snapshot)snapshot=current;return{...current,frozen,identity:await getIdentity()}},async verify(expected){const current=read();const identity=await getIdentity();return{...current,frozen,identity,historyOk:frozen&&!!snapshot&&identity===expected&&!current.busy&&(!snapshot.currentId||current.sessions.some(s=>s.id===snapshot.currentId))&&(!snapshot.currentId||current.currentId===snapshot.currentId)}},release(){frozen=false;snapshot=null;globalThis.__trmaGate=false},async open(id){admission();if(read().busy)throw Error('BUSY');if(modernEnabled()){await openModern(id)}else{const s=legacyStore.getState().sessions.find(s=>s.sessionId===id);if(!s)throw Error('LOCAL_SESSION_NOT_LOADED');await legacy.switchToSession(s)}},dispose(){for(const d of disposables){if(typeof d==='function')d();else d?.dispose?.()}globalThis.__trmaTasks=undefined}};
 globalThis.__trmaTasks=api;
 let lastBusy=false,lastStatus='',lastSessions='';const changed=()=>{try{const r=read(),completed=lastBusy&&!r.busy;lastBusy=r.busy;const status=JSON.stringify([r.ready,r.busy]),ids=JSON.stringify(r.sessions);if(status!==lastStatus){lastStatus=status;void request({op:'taskStatus',busy:r.busy,ready:r.ready}).catch(()=>{lastStatus=''})}if(completed||ids!==lastSessions){lastSessions=ids;void observe(completed)}globalThis.dispatchEvent?.(new Event('trma-task-change'))}catch{}};
 disposables.push(running.subscribe(changed));
 const installModern=()=>{try{
  if(!modern._isStoresInitialized())return false;
  disposables.push(modern.sessionStore.allSessions.subscribe(changed));
  const events=modern.streamDomainService.events;
  disposables.push(events.onStreamStarted(e=>{streams.set(e.sessionId,{id:e.userMessageId||e.agentMessageId,identity:getIdentity(),model:e.modelName||(typeof e.model==='string'?e.model:e.model?.name),at:Date.now()})}));
  disposables.push(events.onTokenUsageReceived(e=>{const r=streams.get(e.sessionId);if(r)r.usage=e.tokenUsage}));
  disposables.push(events.onStreamStopped(e=>{const r=streams.get(e.sessionId);if(!r)return;streams.delete(e.sessionId);const u=r.usage||{},input=u.prompt_tokens_total??u.prompt_tokens,output=u.completion_tokens_total??u.completion_tokens,total=u.total_tokens??(typeof input==='number'&&typeof output==='number'?input+output:undefined);r.identity.then(identity=>observe(true,[{id:r.id||e.userMessageId||e.agentMessageId,sessionId:e.sessionId,model:r.model,input,output,total,at:r.at}],identity)).catch(()=>{})}));return true;
 }catch{return false}};
 if(!installModern()){const timer=setInterval(()=>{if(installModern())clearInterval(timer)},1000);disposables.push(()=>clearInterval(timer))}
 changed();return api;
}
module.exports={mountTasks};
