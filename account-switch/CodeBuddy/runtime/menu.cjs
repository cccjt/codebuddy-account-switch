'use strict';
// Self-contained: serialized into the pinned native menu renderer, no Node APIs.
function mountMenu({item,label,action,readState}) {
 const doc=item.ownerDocument;
 if(!doc.getElementById('cbma-menu-style')){
  const style=doc.createElement('style');style.id='cbma-menu-style';style.textContent=`
  .monaco-scrollable-element .cbma-account-row{min-width:306px!important}
  .cbma-account-row .action-menu-item{width:100%;box-sizing:border-box;gap:8px!important}
  .cbma-account-row .action-menu-item::after{display:none!important}
  .cbma-account-row .cbma-select{appearance:auto!important;-webkit-appearance:auto!important;flex:1 1 140px;min-width:70px;max-width:170px;height:30px;padding:3px 4px;border:1px solid transparent;border-radius:4px;background:var(--vscode-menu-background,#202020);color:var(--vscode-menu-foreground,#eee);font:inherit;cursor:pointer;color-scheme:dark}
  .vs .cbma-account-row .cbma-select{color-scheme:light}
  .cbma-account-row .cbma-select:hover{border-color:var(--vscode-input-border,#505050)}
  .cbma-account-row .cbma-select:disabled{opacity:.55;cursor:not-allowed}
  .cbma-account-row .cbma-select option{background:var(--vscode-menu-background,#202020);color:var(--vscode-menu-foreground,#eee)}
  .cbma-account-row .cbma-manage{flex:0 0 auto;margin-left:auto;height:28px;padding:0 10px;border:1px solid var(--vscode-button-border,#4a4a4a);border-radius:4px;background:transparent;color:var(--vscode-menu-foreground,#eee);font:inherit;font-size:12px;white-space:nowrap;cursor:pointer}
  .cbma-account-row .cbma-manage:hover{background:var(--vscode-toolbar-hoverBackground,#353535)}
  .cbma-account-row .cbma-select:focus-visible,.cbma-account-row .cbma-manage:focus-visible{outline:1px solid var(--vscode-focusBorder,#28b894);outline-offset:1px}
  `;doc.head.appendChild(style);
 }
 const select=doc.createElement('select'),manage=doc.createElement('button');
 select.className='cbma-select';select.setAttribute('aria-label','切换账号');select.disabled=true;
 const loading=doc.createElement('option');loading.textContent=action.label;select.appendChild(loading);
 manage.className='cbma-manage';manage.type='button';manage.textContent='多账号';manage.title='打开多账号管理';manage.setAttribute('aria-label','多账号管理');
 label.style.setProperty('display','none','important');item.insertBefore(select,label);item.appendChild(manage);item.setAttribute('role','group');item.setAttribute('aria-label','账号与多账号管理');
 let disposed=false,switching=false,reading=false,state,firstId,optionsKey='',epoch=0;
 const listeners=[];
 function listen(node,type,fn){node.addEventListener(type,fn);listeners.push(()=>node.removeEventListener(type,fn))}
 for(const node of [select,manage])for(const type of ['pointerdown','pointerup','mousedown','mouseup','click','dblclick','keydown','keyup'])listen(node,type,event=>{if(event.key!=='Escape')event.stopPropagation()});
 function render(next){
  if(disposed)return;state=next;if(firstId===undefined)firstId=state.currentId;
  const accounts=[...state.accounts];if(state.currentId&&!accounts.some(a=>a.id===state.currentId))accounts.unshift({id:state.currentId,name:action.label});
  const balance=a=>{const raw=a.usage?.usageLeft,n=typeof raw==='number'||typeof raw==='string'&&raw.trim()!==''?Number(raw):NaN;return Number.isFinite(n)?n.toLocaleString('zh-CN',{maximumFractionDigits:0}):'—'};
  const key=JSON.stringify(accounts.map(a=>[a.id,a.label,a.name,a.needsLogin,balance(a)]));
  if(key!==optionsKey){optionsKey=key;select.replaceChildren();for(const a of accounts){const option=doc.createElement('option');option.value=a.id;option.disabled=!!a.needsLogin;option.textContent=(a.label&&a.label!==a.id?a.label:a.id===firstId?action.label:a.name||a.id)+' · 积分 '+balance(a)+(a.needsLogin?'（需重新登录）':'');select.appendChild(option)}}
  select.value=state.currentId||'';
  select.disabled=switching||state.busy||state.recovery||state.loginPending||state.phase!=='idle'||!state.currentId||accounts.length<2;
  select.title=state.recovery?'请先在多账号管理中恢复上次切换':state.busy?'当前或后台任务尚未完成，暂不能切换':state.loginPending?'请先完成添加账号':switching||state.phase!=='idle'?'正在切换账号':accounts.length<2?'在右侧“多账号”中添加其他账号':'选择账号，在原任务中继续';
 }
 async function refresh(){if(disposed||switching||reading)return;reading=true;const version=epoch;try{const next=await readState();if(!disposed&&version===epoch)render(next)}catch{if(!disposed&&version===epoch){select.disabled=true;select.title='账号状态暂不可用，请打开右侧多账号管理检查'}}finally{reading=false}}
 listen(manage,'click',()=>{Promise.resolve(action.run({cbmaManage:true})).catch(()=>{manage.title='暂时无法打开，请使用命令面板中的 CodeBuddy：账号管理'})});
 listen(select,'change',async()=>{
  const target=select.value;
  if(select.disabled||!state||target===state.currentId){if(state)select.value=state.currentId||'';return}
  if(!state.accounts.some(a=>a.id===target&&!a.needsLogin)){select.value=state.currentId||'';return}
  switching=true;epoch++;select.disabled=true;select.title='正在切换账号并恢复当前任务';
  try{const next=await action.run({cbmaSelect:target});if(next?.accounts)state=next}
  catch{select.title='切换未完成，请在多账号管理中检查'}
  finally{switching=false;if(!disposed&&state)render(state);await refresh()}
 });
 void refresh();const timer=setInterval(refresh,2000);
 return{dispose(){disposed=true;epoch++;clearInterval(timer);for(const remove of listeners)remove()}};
}
module.exports={mountMenu};
