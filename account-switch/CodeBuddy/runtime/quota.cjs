'use strict';
// These functions are serialized into the pinned native webview; keep them self-contained.
function normalizeQuota(models,result,now=Date.now(),activeModelId){
 const number=v=>(typeof v==='number'||typeof v==='string'&&/^\d+(\.\d+)?$/.test(v.trim()))&&Number.isFinite(Number(v))&&Number(v)>=0?Number(v):null;
 const items=Array.isArray(result?.items)?result.items:[],seen=new Set(),rows=[];
 for(const model of Array.isArray(models)?models:[]){
  if(typeof model?.id!=='string'||!model.id||seen.has(model.id))continue;seen.add(model.id);
  const id=model.id,lower=id.toLowerCase(),matches=i=>typeof i?.model==='string'&&i.model.toLowerCase()===lower;
  // A shared pool does not prove that every linked model was used.
  const current=typeof activeModelId==='string'&&lower===activeModelId.toLowerCase();
  const item=items.find(matches)||(current?items.find(i=>Array.isArray(i?.sharedModels)&&i.sharedModels.some(s=>typeof s==='string'&&s.toLowerCase()===lower)):undefined);
  const used=number(item?.percent),seconds=number(item?.resetAt),valid=used!==null&&seconds!==null,resetAt=valid&&seconds>0?seconds*1000:null,expired=valid&&resetAt!==null&&resetAt<=now;
  const local=Array.isArray(result?.local)?result.local.find(r=>r.id===id):undefined,estimated=local?.status==='estimated'&&number(local.remaining)!==null&&local.remaining<=100&&local.resetAt>now;
  if(!current&&(!valid||used<=0)&&!(local?.calls>0||local?.total>0||local?.unattributedCalls>0))continue;
  const status=valid&&!expired?'available':estimated?'estimated':expired?'expired':'unavailable';
  rows.push({id,current,local,name:String(model.name||model.displayName||id).slice(0,100),status,remaining:status==='available'?Math.max(0,100-used):status==='estimated'?local.remaining:null,resetAt:status==='estimated'?local.resetAt:resetAt,shared:valid&&Array.isArray(item.sharedModels)&&item.sharedModels.length?[...new Set([item.model,...item.sharedModels.filter(s=>typeof s==='string')])]:[]});
 }
 return rows.sort((a,b)=>Number(b.current)-Number(a.current));
}
async function readCurrentQuota({getUserInfo,getModels,getQuota,getActiveModel=()=>null}){
 const active=getActiveModel(),activeModelId=typeof active?.id==='string'?active.id:'',context=JSON.stringify([activeModelId,active?.conversationId||'']);
 const identity=u=>typeof u?.userId==='string'&&u.userId?JSON.stringify([u.userId,u.enterpriseId||'']):null;
 const before=await getUserInfo(),key=identity(before);if(!key)throw Error('QUOTA_LOGIN_REQUIRED');
 const models=await getModels();if(!Array.isArray(models))throw Error('QUOTA_UNAVAILABLE');
 const safe=models.filter(m=>typeof m?.id==='string'&&m.id).map(m=>({id:m.id,name:String(m.name||m.displayName||m.id).slice(0,100)}));
 if(activeModelId&&!safe.some(m=>m.id===activeModelId))safe.push({id:activeModelId,name:String(active.name||activeModelId).slice(0,100)});
 const result=await getQuota([...new Set(safe.map(m=>m.id))]),after=await getUserInfo();
 if(key!==identity(after))throw Error('QUOTA_ACCOUNT_CHANGED');
 const latest=getActiveModel();if(context!==JSON.stringify([typeof latest?.id==='string'?latest.id:'',latest?.conversationId||'']))throw Error('QUOTA_MODEL_CHANGED');
 if(!result||!Array.isArray(result.items))throw Error('QUOTA_UNAVAILABLE');
 const local=Array.isArray(result.local)?result.local.filter(r=>safe.some(m=>m.id===r?.id)&&Number.isFinite(r.total)&&r.total>=0&&Number.isFinite(r.calls)&&r.calls>=0).map(r=>({id:r.id,total:r.total,calls:r.calls,credit:Number.isFinite(r.credit)&&r.credit>=0?r.credit:null,creditIncomplete:r.creditIncomplete===true,status:['estimated','learning','expired','incomplete'].includes(r.status)?r.status:'learning',remaining:Number.isFinite(r.remaining)&&r.remaining>=0&&r.remaining<=100?r.remaining:null,resetAt:Number.isFinite(r.resetAt)?r.resetAt:null,calibratedAt:Number.isFinite(r.calibratedAt)?r.calibratedAt:null,intervals:Number.isFinite(r.intervals)?r.intervals:0,unattributedCalls:Number.isFinite(r.unattributedCalls)?r.unattributedCalls:0,unattributedTotal:Number.isFinite(r.unattributedTotal)&&r.unattributedTotal>=0?r.unattributedTotal:0,unattributedCredit:Number.isFinite(r.unattributedCredit)&&r.unattributedCredit>=0?r.unattributedCredit:null})):[];
 return{identity:key,label:String(after.userNickname||after.userName||'当前账号'),activeModelId,models:safe,result:{items:result.items,local,localUnavailable:result.localUnavailable===true||!Array.isArray(result.local),officialUnavailable:result.officialUnavailable===true,ageMs:Number.isFinite(result.ageMs)&&result.ageMs>=0?result.ageMs:0},fetchedAt:Date.now()};
}
function mountQuota({icon,readQuota,subscribe,subscribeModel,normalize}){
 const trigger=icon.closest('[data-cb-toolbar-id="cbma-model-quota"]')||icon.closest('[role="button"]')||icon.parentElement;
 if(!trigger)return()=>{};
 let disposed=false,opened=false,epoch=0,hideTimer,unsubscribe,unsubscribeModel,suppressFocus=false;
 const doc=icon.ownerDocument,win=doc.defaultView,make=(tag,cls,text)=>{const e=doc.createElement(tag);if(cls)e.className=cls;if(text!==undefined)e.textContent=text;return e};
 const id='cbma-quota-'+Math.random().toString(36).slice(2),popup=make('section','cbma-quota-popover');popup.id=id;popup.hidden=true;popup.setAttribute('role','dialog');popup.setAttribute('aria-label','当前账号模型剩余额度');
 const style=make('style');style.textContent=`.cbma-quota-popover[hidden]{display:none!important}.cbma-quota-popover{position:fixed;z-index:2147483000;width:350px;max-width:calc(100vw - 16px);max-height:calc(100vh - 24px);display:flex;flex-direction:column;box-sizing:border-box;padding:16px;color:var(--vscode-editorWidget-foreground,var(--vscode-foreground,#d9d9df));background:var(--vscode-editorWidget-background,#242428);border:1px solid var(--vscode-widget-border,#414148);border-radius:12px;box-shadow:0 10px 35px #0005;font:12px/1.5 var(--vscode-font-family,"Segoe UI","Microsoft YaHei",sans-serif)}.cbma-quota-heading{display:flex;align-items:center;justify-content:space-between;gap:12px;margin-bottom:4px}.cbma-quota-heading strong{font-weight:600;font-size:13px}.cbma-quota-popover button{font:inherit;color:inherit;cursor:pointer;border:1px solid var(--vscode-widget-border,#5555);border-radius:6px;background:transparent;padding:3px 8px}.cbma-quota-popover button:disabled{opacity:.45;cursor:default}.cbma-quota-popover button:focus-visible{outline:2px solid var(--vscode-focusBorder,#75b7ff);outline-offset:2px}.cbma-quota-subtitle,.cbma-quota-note,.cbma-quota-reset,.cbma-quota-shared{color:var(--vscode-descriptionForeground,#a0a0aa);font-size:11px}.cbma-quota-subtitle{margin:0 0 12px}.cbma-quota-list{overflow:auto;min-height:0;max-height:360px;overscroll-behavior:contain}.cbma-quota-list::-webkit-scrollbar{width:6px}.cbma-quota-list::-webkit-scrollbar-track{background:transparent}.cbma-quota-list::-webkit-scrollbar-thumb{background:var(--vscode-scrollbarSlider-background,#ffffff30);border-radius:6px}.cbma-quota-row{padding:11px 0;border-top:1px solid var(--vscode-widget-border,#ffffff15)}.cbma-quota-row-heading{display:flex;gap:10px;justify-content:space-between;align-items:baseline}.cbma-quota-model{overflow-wrap:anywhere;font-weight:500}.cbma-quota-value{white-space:nowrap;color:var(--vscode-charts-green,#85cead);font-variant-numeric:tabular-nums}.cbma-quota-row[data-level=low] .cbma-quota-value{color:var(--vscode-charts-yellow,#e4bd77)}.cbma-quota-row[data-level=empty] .cbma-quota-value{color:var(--vscode-errorForeground,#f48771)}.cbma-quota-row[data-level=unknown] .cbma-quota-value{color:var(--vscode-descriptionForeground,#a0a0aa)}.cbma-quota-meter{display:block;width:100%;height:7px;margin:7px 0;accent-color:var(--vscode-charts-green,#85cead)}.cbma-quota-meter::-webkit-meter-bar{background:var(--vscode-progressBar-background,#8882);border:0;border-radius:8px}.cbma-quota-meter::-webkit-meter-optimum-value{background:#79c7a6}.cbma-quota-row[data-level=low] meter::-webkit-meter-optimum-value{background:#e4bd77}.cbma-quota-note{border-top:1px solid var(--vscode-widget-border,#ffffff15);padding-top:12px;margin:10px 0 0}.cbma-quota-message{padding:18px 0;color:var(--vscode-descriptionForeground,#a0a0aa)}.cbma-quota-icon{display:inline-flex;width:18px;height:18px;align-items:center;justify-content:center}`;
 doc.head.append(style);doc.body.append(popup);trigger.setAttribute('aria-haspopup','dialog');trigger.setAttribute('aria-controls',id);trigger.setAttribute('aria-expanded','false');
 const title=make('div','cbma-quota-heading'),refresh=make('button',null,'刷新');refresh.type='button';refresh.setAttribute('aria-label','刷新模型额度');title.append(make('strong',null,'模型剩余额度'),refresh);
 const subtitle=make('div','cbma-quota-subtitle','当前登录账号'),list=make('div','cbma-quota-list'),note=make('p','cbma-quota-note','任务结束后更新积分和 Tokens。本地估算由官方额度校准；其他设备消耗及计费权重会影响精度。');list.setAttribute('aria-live','polite');popup.append(title,subtitle,list,note);
 function position(){if(!opened)return;const r=trigger.getBoundingClientRect(),w=popup.offsetWidth,h=popup.offsetHeight;popup.style.left=Math.max(8,Math.min(win.innerWidth-w-8,r.left-w-10))+'px';popup.style.top=Math.max(8,Math.min(win.innerHeight-h-8,r.bottom-h))+'px'}
 function message(text){list.replaceChildren(make('div','cbma-quota-message',text));position()}
 function render(data){
  const rows=normalize(data.models,data.result,Date.now(),data.activeModelId),name=data.label;subtitle.textContent=(name.length>4?name.slice(0,2)+'***'+name.slice(-2):name.slice(0,1)+'***')+' · '+new Date(data.fetchedAt-data.result.ageMs).toLocaleTimeString('zh-CN',{hour:'2-digit',minute:'2-digit',second:'2-digit'})+' 更新'+(data.result.ageMs>1000?'（服务端接口缓存）':'');list.replaceChildren();
  for(const r of rows){const row=make('div','cbma-quota-row'),heading=make('div','cbma-quota-row-heading');row.dataset.model=r.id;row.dataset.level=!['available','estimated'].includes(r.status)?'unknown':r.remaining<=0?'empty':r.remaining<=20?'low':'normal';heading.append(make('span','cbma-quota-model',r.name+(r.current?' · 当前模型':'')),make('span','cbma-quota-value',r.status==='unavailable'?(r.local?.unattributedCalls>0&&!r.local.calls?'待归属':r.local?'待校准':'暂未提供'):r.status==='expired'?'等待刷新':(r.status==='estimated'?'估算剩余 ':'剩余 ')+r.remaining.toLocaleString('zh-CN',{maximumFractionDigits:1})+'%'));row.append(heading);
   if(r.status==='available'||r.status==='estimated'){const meter=make('meter','cbma-quota-meter');meter.min=0;meter.max=100;meter.value=r.remaining;meter.setAttribute('aria-label',r.name+'剩余额度');row.append(meter)}
   row.append(make('div','cbma-quota-reset',r.status==='expired'?'已到重置时间，等待接口返回新周期':r.resetAt?'重置 '+new Date(r.resetAt).toLocaleString('zh-CN',{month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit'}):r.status==='unavailable'?(r.local?.status==='incomplete'?'部分本地记录无法读取，暂停估算':r.local?.status==='expired'?'等待官方新周期数据校准':r.local?.unattributedCalls>0&&!r.local.calls?'本地记录尚无账号归属，暂无法估算剩余':r.local?'校准样本不足，暂无法估算剩余':'官方未返回额度，暂无法计算剩余'):'重置时间暂未提供'));
   if(r.local){if(r.local.calls>0||!r.local.unattributedCalls)row.append(make('div','cbma-quota-local','本机今日已归属 '+(Number.isFinite(r.local.credit)?r.local.credit.toLocaleString('zh-CN',{maximumFractionDigits:0})+' 积分'+(r.local.creditIncomplete?'（部分记录）':'')+' · ':'积分未记录 · ')+r.local.total.toLocaleString('zh-CN')+' Tokens · '+r.local.calls+' 次调用'));if(r.status==='estimated')row.append(make('div','cbma-quota-shared','本地估算 · '+r.local.intervals+' 个校准区间'));if(r.local.unattributedCalls>0)row.append(make('div','cbma-quota-shared','本机今日未归属 '+r.local.unattributedTotal.toLocaleString('zh-CN')+' Tokens'+(Number.isFinite(r.local.unattributedCredit)?' · '+r.local.unattributedCredit.toLocaleString('zh-CN',{maximumFractionDigits:0})+' 积分':'')+' · '+r.local.unattributedCalls+' 次调用（未计入当前账号）'))}
   if(r.shared.length>1)row.append(make('div','cbma-quota-shared','共享额度：'+r.shared.join(' / ')));list.append(row);
  }
  if(data.result.officialUnavailable)subtitle.textContent+=' · 官方接口暂不可用';if(data.result.localUnavailable)subtitle.textContent+=' · 本地统计暂不可用';
  if(!rows.length)message('暂无有消耗的模型额度记录。');position();
 }
 async function load(quiet=false){if(!opened||disposed)return;const ticket=++epoch;refresh.disabled=true;if(quiet!==true||!list.children.length){subtitle.textContent='正在读取当前账号…';message('正在查询模型额度…')}try{const data=await readQuota();if(disposed||!opened||ticket!==epoch)return;render(data)}catch(e){if(disposed||!opened||ticket!==epoch)return;subtitle.textContent='当前登录账号';message(e?.message==='QUOTA_LOGIN_REQUIRED'?'请先登录 CodeBuddy。':e?.message==='QUOTA_ACCOUNT_CHANGED'?'账号已变更，请重新刷新。':'暂时无法读取额度，请稍后刷新。')}finally{if(!disposed&&ticket===epoch){refresh.disabled=false}}}
 function open(){clearTimeout(hideTimer);if(opened||disposed)return;opened=true;popup.hidden=false;trigger.setAttribute('aria-expanded','true');load();position()}
 function close(){opened=false;++epoch;clearTimeout(hideTimer);popup.hidden=true;list.replaceChildren();trigger.setAttribute('aria-expanded','false');refresh.disabled=false;}
 function leave(){clearTimeout(hideTimer);hideTimer=setTimeout(()=>{if(!popup.matches(':hover')&&!trigger.matches(':hover')&&!popup.contains(doc.activeElement)&&!trigger.contains(doc.activeElement))close()},180)}
 function focus(){if(!suppressFocus)open()}
 function click(e){e.preventDefault();e.stopPropagation();open()}
 function triggerKey(e){if(e.key==='Enter'||e.key===' '){e.preventDefault();e.stopPropagation();open()}}
 function key(e){if(e.key==='Escape'&&opened){e.preventDefault();e.stopPropagation();const restore=popup.contains(doc.activeElement);close();if(restore){suppressFocus=true;trigger.focus();suppressFocus=false}}}
 function invalidate(){++epoch;list.replaceChildren();subtitle.textContent='正在更新当前账号和模型…';if(opened)load()}
 const listeners=[];function on(target,event,handler,capture=false){target.addEventListener(event,handler,capture);listeners.push(()=>target.removeEventListener(event,handler,capture))}
 on(trigger,'mouseenter',open);on(trigger,'mouseleave',leave);on(trigger,'focusin',focus);on(trigger,'focusout',leave);on(trigger,'click',click,true);on(trigger,'keydown',triggerKey,true);
 on(popup,'mouseenter',()=>clearTimeout(hideTimer));on(popup,'mouseleave',leave);on(popup,'focusout',leave);on(refresh,'click',load);on(doc,'keydown',key,true);on(win,'resize',position);on(win,'scroll',position,true);
 on(doc,'visibilitychange',()=>{if(doc.hidden)close()});
 unsubscribeModel=subscribeModel?.(invalidate);
 Promise.resolve().then(()=>subscribe(invalidate)).then(fn=>{if(disposed)fn?.();else unsubscribe=fn}).catch(()=>{});
 const observer=typeof ResizeObserver==='function'?new ResizeObserver(position):null;observer?.observe(trigger);
 return()=>{disposed=true;close();listeners.forEach(off=>off());unsubscribe?.();unsubscribeModel?.();observer?.disconnect();popup.remove();style.remove();for(const a of ['aria-haspopup','aria-controls','aria-expanded'])trigger.removeAttribute(a)};
}
// Only settled turns refresh automatically. Approval/background waits remain active.
function notifyQuotaContext(context,activity,identity,onSettled){
 const model=context.model||{},next={id:model.id,conversationId:model.conversationId,identity,activity},previous=context.snapshot;
 context.snapshot=next;
 const changed=!previous||previous.id!==next.id||previous.conversationId!==next.conversationId||previous.identity!==identity;
 const active=['preparing','running','summarizing','waiting_user_input','waiting_background_agents','cancelling'];
 const terminal=['idle','completed','cancelled','error','interrupted'];
 const settled=!changed&&active.includes(previous?.activity)&&terminal.includes(activity);
 if(changed||settled)for(const fn of context.listeners)fn();
 if(settled&&typeof onSettled==='function')onSettled(identity);
}
module.exports={normalizeQuota,readCurrentQuota,mountQuota,notifyQuotaContext};
