'use strict';
// Desktop widget adapters. Serialized with the existing quota panel into its renderer.
async function readWorkbenchQuota({channel,getContext,readQuota}){
 const start={...getContext()},key=c=>JSON.stringify([c.conversationId,c.cwd,c.mode,c.model,c.identity]);
 const selection=()=>start.conversationId?channel.callConversationMethod({conversationId:start.conversationId,method:'getModelSelection'}):channel.getDraftModelSelection(start.cwd,start.mode);
 const snapshot=await selection();
 if(!Array.isArray(snapshot?.options)||!snapshot.selection)throw Error('QUOTA_UNAVAILABLE');
 const modelId=s=>s.selection.autoMode?'auto-chat':s.selection.modelId||'';
 const id=modelId(snapshot),model=snapshot.options.find(m=>m.id===id);
 const account=()=>{const a=channel.getAccountSnapshot();return a?{userId:a.uid,enterpriseId:a.enterpriseId,userNickname:a.nickname||a.enterpriseUserName}:null};
 const data=await readQuota({getUserInfo:account,getModels:async()=>snapshot.options,getActiveModel:()=>({id,name:model?.name||model?.displayName||id,conversationId:key(getContext())}),getQuota:ids=>channel.getModelFreeQuota([...ids,'__cbma_local_quota_v1__'])});
 const latest=await selection();
 if(key(start)!==key(getContext())||modelId(latest)!==id)throw Error('QUOTA_MODEL_CHANGED');
 if(data.identity!==JSON.stringify([account()?.userId,account()?.enterpriseId||'']))throw Error('QUOTA_ACCOUNT_CHANGED');
 return data;
}
function mountWorkbenchQuota({root,channel,context,read,readQuota,mountQuota,normalize}){
 if(!root||!channel?.getModelFreeQuota)return()=>{};
 const doc=root.ownerDocument,win=doc.defaultView,listeners=new Set();let disposed=false,frame=0,snapshot,composer;
 const button=doc.createElement('button');button.type='button';button.className='cbma-workbench-quota';button.setAttribute('aria-label','模型用量与剩余额度');button.setAttribute('role','button');button.hidden=true;
 const icon=doc.createElement('span');icon.className='cbma-quota-icon';icon.innerHTML='<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" aria-hidden="true"><path d="M4 20h16M6 16v-5m6 5V4m6 12V8"/></svg>';button.append(icon);
 const style=doc.createElement('style');style.textContent='.cbma-workbench-quota[hidden]{display:none!important}.cbma-workbench-quota{position:fixed;z-index:1000;display:grid;place-items:center;width:34px;height:34px;padding:0;border:1px solid var(--cb-color-border-subtle,#8883);border-radius:50%;background:var(--cb-color-surface-floating,var(--vscode-editorWidget-background,#f2f3f4));color:var(--vscode-foreground,#536174);cursor:pointer;box-shadow:0 2px 8px #0001}.cbma-workbench-quota:hover{background:var(--vscode-list-hoverBackground,#8882)}.cbma-workbench-quota:focus-visible{outline:2px solid var(--vscode-focusBorder,#1687d9);outline-offset:2px}';doc.head.append(style);doc.body.append(button);
 const off=[];function on(event,fn){channel.on(event,fn);off.push(()=>channel.off(event,fn))}
 const invalidate=()=>{for(const fn of listeners)fn()};
 function position(){
  frame=0;if(disposed)return;const current=context.context||{};
  const surface=current.conversationId?[...root.querySelectorAll('[data-cbma-conversation-id]')].find(e=>e.dataset.cbmaConversationId===current.conversationId):root.querySelector('.agents-content');
  const next=surface?.querySelector('[data-cb-input-area]')||surface?.querySelector('[data-cb-composer-anchor]');
  if(composer!==next){if(composer)resize?.unobserve(composer);composer=next;if(composer)resize?.observe(composer)}
  const r=composer?.getBoundingClientRect(),content=root.querySelector('.agents-content')?.getBoundingClientRect();
  const hidden=!current.visible||!r||!r.width||!r.height||!content;
  if(button.hidden!==hidden){button.hidden=hidden;if(hidden)button.dispatchEvent(new win.KeyboardEvent('keydown',{key:'Escape',bubbles:true}))}
  if(hidden)return;
  button.style.left=Math.max(content.left+8,Math.min(win.innerWidth-42,content.right-42))+'px';button.style.top=Math.max(content.top+8,Math.min(win.innerHeight-42,r.top-62))+'px';
 }
 function schedule(){if(!disposed&&!frame)frame=win.requestAnimationFrame(position)}
 const resize=typeof ResizeObserver==='function'?new ResizeObserver(schedule):null;resize?.observe(root);
 const observer=new MutationObserver(schedule);observer.observe(root,{childList:true,subtree:true});win.addEventListener('resize',schedule);win.addEventListener('scroll',schedule,true);
 context.update=()=>{const c=context.context||{},next={key:JSON.stringify([c.conversationId,c.cwd,c.mode,c.model,c.identity,c.visible]),activity:c.activity},before=snapshot;snapshot=next;schedule();const active=['working','planning','pending','Working','Planning','Awaiting','preparing','running','summarizing','waiting_user_input','waiting_background_agents','cancelling'];const settled=['Completed','Failed','Cancelled','Idle','idle','completed','error','cancelled','interrupted'];if(!before||before.key!==next.key||active.includes(before.activity)&&settled.includes(next.activity))invalidate()};
 const cleanup=mountQuota({icon,normalize,readQuota:()=>read({channel,getContext:()=>context.context||{},readQuota}),subscribe:fn=>{listeners.add(fn);return()=>listeners.delete(fn)},subscribeModel:()=>()=>{}});
 on('account-changed',invalidate);on('agentsWindowEvent',e=>{if(['model-selection-invalidated','model-catalog-changed'].includes(e?.type))invalidate()});
 context.update();
 return()=>{disposed=true;delete context.update;if(frame)win.cancelAnimationFrame(frame);observer.disconnect();resize?.disconnect();win.removeEventListener('resize',schedule);win.removeEventListener('scroll',schedule,true);off.forEach(fn=>fn());cleanup();listeners.clear();button.remove();style.remove()};
}
module.exports={readWorkbenchQuota,mountWorkbenchQuota};
