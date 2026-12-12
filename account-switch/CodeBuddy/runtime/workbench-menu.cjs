'use strict';
// Serialized into the local desktop renderer, never the remote Agents web entry.
function mountWorkbenchMenu({root,request,mountMenu}){
 const doc=root.ownerDocument,records=new Map(),footers=new Map();let disposed=false,status=null,revision=0,reading=false,pending=false;
 if(!doc.getElementById('cbma-workbench-style')){
  const style=doc.createElement('style');style.id='cbma-workbench-style';style.textContent='.cbma-workbench-header{display:flex!important;align-items:center;flex-direction:row!important;flex-wrap:wrap;gap:8px}.cbma-workbench-header .cbma-select{max-width:none!important;flex:1 1 90px!important;width:90px}.cbma-workbench-header .cbma-manage{padding:0 8px!important}.cbma-workbench-error{flex-basis:100%;font-size:12px;color:var(--cb-text-error,#f48771);white-space:normal}';doc.head.appendChild(style);
 }
 if(!doc.getElementById('cbma-workbench-balance-style')){
  const style=doc.createElement('style');style.id='cbma-workbench-balance-style';style.textContent='.agents-account-trigger .agents-account-name{flex:0 1 auto}.cbma-workbench-balance{flex:0 0 auto;white-space:nowrap;font:inherit;font-variant-numeric:tabular-nums;color:inherit;opacity:.8}';doc.head.appendChild(style);
 }
 function renderBalances(){
  const account=status?.accounts?.find(a=>a.id===status.currentId),raw=account?.usage?.usageLeft,n=typeof raw==='number'||typeof raw==='string'&&raw.trim()!==''?Number(raw):NaN;
  const value=status?.currentId&&Number.isFinite(n)?n.toLocaleString('zh-CN',{maximumFractionDigits:0}):'—';
  for(const {badge}of footers.values()){
   const text='· 积分 '+value;if(badge.textContent!==text)badge.textContent=text;
   badge.title=value==='—'?'尚未读取当前账号积分，可在多账号设置中刷新':'当前账号积分余额，以最近一次成功刷新为准';
  }
 }
 function acceptStatus(next){if(disposed)return;revision++;status=next;renderBalances()}
 async function refreshStatus(){
  if(disposed||!footers.size)return;if(reading){pending=true;return}reading=true;const version=revision;
  try{const next=await request({op:'accountStatus'});if(!disposed&&version===revision)acceptStatus(next)}
  catch{if(!disposed&&version===revision)acceptStatus(null)}
  finally{reading=false;if(pending){pending=false;void refreshStatus()}}
 }
 function scan(){
  if(disposed)return;
  let changed=false;
  for(const [label,record]of footers)if(!label.isConnected){record.badge.remove();footers.delete(label);changed=true}
  for(const label of root.querySelectorAll('.agents-account-trigger .agents-account-name')){
   let record=footers.get(label);
   if(!record){const badge=doc.createElement('span');badge.className='cbma-workbench-balance';record={badge,name:label.textContent};footers.set(label,record);changed=true}
   if(record.name!==label.textContent){record.name=label.textContent;changed=true}
   if(record.badge.previousSibling!==label)label.after(record.badge);
  }
  if(changed){acceptStatus(null);void refreshStatus()}
  for(const [header,record]of records)if(!header.isConnected||!header.contains(record.label)){record.dispose();records.delete(header)}
  for(const header of doc.querySelectorAll('.agents-account-menu .agents-account-header')){
   if(records.has(header))continue;const label=header.querySelector('.agents-account-name');if(!label)continue;
   const display=label.style.getPropertyValue('display'),priority=label.style.getPropertyPriority('display'),role=header.getAttribute('role'),aria=header.getAttribute('aria-label');
   header.classList.add('cbma-account-row','cbma-workbench-header');
   const error=doc.createElement('div');error.className='cbma-workbench-error';error.setAttribute('role','alert');error.hidden=true;
   const action={label:label.textContent,run:async event=>{
    error.hidden=true;
    try{if(!event.cbmaManage)acceptStatus(null);const next=await request(event.cbmaManage?{op:'openManager'}:{op:'switch',id:event.cbmaSelect});if(next?.accounts)acceptStatus(next);return next}
    catch(e){error.textContent=e?.message==='BUSY'?'还有任务在运行或等待确认，完成后才能切换。':e?.message==='RELOGIN_REQUIRED'?'此账号需要重新登录，请打开多账号设置。':'操作未完成，请稍后重试或在多账号设置中检查。';error.hidden=false;throw e}
    finally{void refreshStatus()}
   }};
   const control=mountMenu({item:header,label,action,readState:async()=>{const version=revision,next=await request({op:'state'});if(version===revision)acceptStatus(next);return next}});
   const select=header.querySelector('.cbma-select'),manage=header.querySelector('.cbma-manage');manage.textContent='多账号设置';manage.title='在编辑器中打开多账号设置';header.appendChild(error);
   records.set(header,{label,dispose(){control.dispose();select.remove();manage.remove();error.remove();label.style.setProperty('display',display,priority);header.classList.remove('cbma-account-row','cbma-workbench-header');for(const [key,value]of [['role',role],['aria-label',aria]])if(value===null)header.removeAttribute(key);else header.setAttribute(key,value)}});
  }
 }
 const observer=new MutationObserver(scan);observer.observe(doc.body,{childList:true,characterData:true,subtree:true});scan();const timer=setInterval(refreshStatus,5000);
 return{dispose(){disposed=true;revision++;clearInterval(timer);observer.disconnect();for(const record of records.values())record.dispose();records.clear();for(const {badge}of footers.values())badge.remove();footers.clear()}};
}
module.exports={mountWorkbenchMenu};
