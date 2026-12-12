'use strict';
// Serialized into both native renderers. Touch only the original user-card header.
function mountNativeMenu({getState,refresh,act,open,isPending}){
 const cards=new Map;
 const styleText=`
 .icube-user-card__account_wrapper.trma-account-header icube-avatar-uploader,
 .trma-account-header .icube-user-card__account__username_text{display:none!important}
 .trma-account-header .icube-user-card__account{min-width:0;flex:1}
 .trma-account-header .icube-user-card__account__info{min-width:0;gap:6px!important}
 .trma-account-select{min-width:0;max-width:100%;width:100%;flex:1;font:inherit;color:var(--vscode-foreground,#d4d4d4);background:var(--vscode-dropdown-background,#252830);border:1px solid var(--vscode-widget-border,#414651);border-radius:6px;padding:6px 4px;cursor:pointer}
 .trma-account-select:disabled{opacity:.55;cursor:default}
 .trma-account-select:focus-visible,.trma-account-actions button:focus-visible{outline:2px solid var(--vscode-focusBorder,#7bd4b1);outline-offset:1px}
 .trma-account-actions{display:flex;gap:8px;padding:8px 8px 12px;border-bottom:1px solid var(--vscode-widget-border,#363a3d)}
 .trma-account-actions button{flex:1;font:inherit;color:var(--vscode-foreground,#d4d4d4);background:var(--vscode-button-secondaryBackground,#363c46);border:0;border-radius:6px;padding:7px 4px;cursor:pointer}
 .trma-account-actions button:disabled{opacity:.55;cursor:default}
 .trma-account-actions button:hover:not(:disabled){background:var(--vscode-button-secondaryHoverBackground,#444b56)}
 `;
 const stop=e=>e.stopPropagation();
 function sync(card,entry){
  const root=card.shadowRoot;if(!root)return;
  entry.observer.disconnect();
  try{
   const header=root.querySelector('.icube-user-card__account_wrapper'),info=header?.querySelector('.icube-user-card__account__info');
   if(!header||!info)return;
   if(!root.querySelector('style[data-trma-menu]')){const style=document.createElement('style');style.dataset.trmaMenu='';style.textContent=styleText;root.append(style)}
   header.classList.add('trma-account-header');
   let select=info.querySelector('.trma-account-select');
   if(!select){select=document.createElement('select');select.className='trma-account-select';select.setAttribute('aria-label','手机号 · 切换账号');select.addEventListener('pointerdown',stop);select.addEventListener('click',stop);select.addEventListener('keydown',stop);select.addEventListener('focus',()=>void refresh());select.addEventListener('change',e=>{stop(e);const id=select.value;if(id&&id!==getState()?.currentId)void act('switch',{id})});info.prepend(select)}
   const state=getState(),accounts=state?.accounts||[];
   const options=accounts.map(a=>({id:a.id,text:a.phone||('手机号未提供 · '+(a.label||a.name||a.id))}));
   // Retain the live select during focus/refresh so the native popup isn't dismissed.
   const signature=JSON.stringify(options);
   if(select.dataset.options!==signature){select.replaceChildren();for(const a of options){const option=document.createElement('option');option.value=a.id;option.textContent=a.text;select.append(option)}if(!options.length){const option=document.createElement('option');option.value='';option.textContent='正在读取账号';select.append(option)}select.dataset.options=signature}
   select.value=state?.currentId||'';
   select.disabled=isPending()||!state||state.phase!=='idle'||state.busy||state.loginPending||state.batchPending||accounts.length<2;
   select.title=state?.busy?'任务进行中，完成后可切换':options.find(a=>a.id===state?.currentId)?.text||'手机号 · 切换账号';
   let actions=root.querySelector('.trma-account-actions');
   if(!actions){actions=document.createElement('div');actions.className='trma-account-actions';actions.addEventListener('click',stop);const checkin=document.createElement('button');checkin.type='button';checkin.className='trma-checkin-all';checkin.addEventListener('click',()=>void act('checkinAll'));const manage=document.createElement('button');manage.type='button';manage.textContent='账号管理';manage.addEventListener('click',()=>{card.visible=false;open('accounts')});actions.append(checkin,manage);header.after(actions)}
   const checkin=actions.querySelector('.trma-checkin-all');checkin.textContent=state?.batchPending?'正在签到…':'全部签到';checkin.disabled=isPending()||!accounts.length||state?.phase!=='idle'||state?.loginPending||state?.batchPending;
  }finally{entry.observer.observe(root,{childList:true,subtree:true})}
 }
 function scan(){
  for(const [card,entry]of cards)if(!card.isConnected){entry.observer.disconnect();cards.delete(card)}
  for(const card of document.querySelectorAll('icube-user-card')){
   if(!card.shadowRoot||cards.has(card))continue;
   const entry={observer:new MutationObserver(()=>sync(card,entry))};cards.set(card,entry);sync(card,entry);
  }
 }
 const update=()=>{scan();for(const [card,entry]of cards)sync(card,entry)};
 const observer=new MutationObserver(records=>{if(records.some(r=>[...r.addedNodes,...r.removedNodes].some(n=>n.nodeType===1&&(n.matches?.('icube-user-card')||n.querySelector?.('icube-user-card')))))scan()});
 observer.observe(document.body,{childList:true,subtree:true});
 const onToggle=()=>{update();void refresh()};window.addEventListener('icube:user-card-toggle-visible',onToggle);
 customElements.whenDefined('icube-user-card').then(()=>queueMicrotask(update));scan();
 return{update,dispose(){observer.disconnect();for(const entry of cards.values())entry.observer.disconnect();cards.clear();window.removeEventListener('icube:user-card-toggle-visible',onToggle)}};
}
module.exports={mountNativeMenu};
