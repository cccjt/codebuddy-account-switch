'use strict';
function mountRenderer({ipc,commands,getIdentity,css,mountNativeMenu,getNotifications,checkinFeedback}){
 if(globalThis.__trmaRenderer)return globalThis.__trmaRenderer;
 const CHANNEL='vscode:traeMultiAccount:request',EVENT='vscode:traeMultiAccount:event';
 const errors={BUSY:'当前或后台任务尚未完成，暂不能切换账号。',TASK_STATE_UNAVAILABLE:'任务状态尚未就绪，请先打开 Trae 对话页面后重试。',RECOVERY_REQUIRED:'上次切换需要恢复，请点击“恢复原账号”。',RELOGIN_REQUIRED:'登录态已过期，请重新添加此账号。',HISTORY_VERIFY_FAILED:'未能确认原任务仍可继续，已尝试恢复原账号。',ACCOUNT_TYPE_UNSUPPORTED:'此版本支持 Trae 国内版个人账号。',CURRENT_ACCOUNT_REMOVE:'不能移除当前正在使用的账号。',RUNTIME_UNAVAILABLE:'原生接口尚未就绪。',OPERATION_FAILED:'操作未完成，请稍后重试。',API_PROTOCOL:'官方接口返回的数据暂无法识别。',API_REJECTED:'官方接口未接受此次请求。',LOGIN_PENDING:'请先完成或取消正在进行的登录。'};
 async function request(value){const r=await ipc.invoke(CHANNEL,value);if(!r?.ok)throw Error(r?.error||'RUNTIME_UNAVAILABLE');return r.value}
 globalThis.__trmaRequest=request;globalThis.__trmaGetIdentity=getIdentity;
 globalThis.__trmaGuard=async fn=>{if(globalThis.__trmaGate)throw Error('SWITCH_IN_PROGRESS');const lease=await request({op:'admit'});try{if(globalThis.__trmaGate)throw Error('SWITCH_IN_PROGRESS');return await fn()}finally{await request({op:'releaseAdmission',lease})}};
 let state=null,pending=false,tab='accounts',host,root,dialog,body,restoreFocus,nativeMenu,mask=false;
 const el=(tag,cls,text)=>{const n=document.createElement(tag);if(cls)n.className=cls;if(text!==undefined)n.textContent=String(text);return n};
 const num=n=>typeof n==='number'&&Number.isFinite(n)?Math.floor(n).toLocaleString('zh-CN'):'—';
 const name=a=>{const n=a?.label||a?.name||a?.id||'未登录';return mask&&n.length>4?n.slice(0,2)+'***'+n.slice(-2):n};
 let notificationService;const pendingNotifications=[];
 function notify(text,severity=1){const message={message:String(text),severity,source:'Trae 多账号'};if(notificationService)notificationService.notify(message);else if(!pendingNotifications.some(x=>x.message===message.message&&x.severity===severity)){pendingNotifications.push(message);if(pendingNotifications.length>20)pendingNotifications.shift()}}
 function bindNotifications(accessor){if(notificationService)return;notificationService=getNotifications?.(accessor);if(notificationService)for(const message of pendingNotifications.splice(0))notificationService.notify(message)}
 function button(text,fn,primary=false){const b=el('button',primary?'primary':'',text);b.type='button';b.disabled=pending;b.onclick=()=>Promise.resolve().then(fn).catch(e=>notify(errors[e.message]||e.message||'操作未完成',3));return b}
 async function act(op,args={}){if(pending)return;pending=true;render();try{const result=await request({op,...args});if(op==='checkinAll'){const feedback=checkinFeedback.summary(result,state?.accounts||[]);notify(feedback.message,feedback.severity)}else if(op==='usage')notify('积分已刷新');else if(op==='switch')notify('账号已切换');else if(op==='recover')notify('原账号已恢复，可以继续切换账号');await refresh()}catch(e){notify(errors[e.message]||'操作未完成（'+e.message+'）',3)}finally{pending=false;render()}}
 async function refresh(){try{state=await request({op:'state'});render()}catch(e){notify(errors[e.message]||'连接运行时失败，请正常退出并重新打开 Trae。',3)}}
 function close(){dialog.hidden=true;restoreFocus?.focus?.()}
 function open(page='accounts'){ensure();restoreFocus=root.activeElement||document.activeElement;tab=page;dialog.hidden=false;render();dialog.querySelector('button')?.focus();void refresh()}
 function ensure(){if(host)return;host=el('div');host.id='trae-multi-account';document.body.append(host);root=host.attachShadow({mode:'open'});const style=el('style');style.textContent=css;root.append(style);
  dialog=el('div','backdrop');dialog.hidden=true;const panel=el('section','manager');panel.setAttribute('role','dialog');panel.setAttribute('aria-modal','true');panel.setAttribute('aria-label','Trae 多账号管理');const aside=el('aside');aside.append(el('h2','','Trae'),el('p','muted','多账号 · 本地任务'));for(const [id,label] of [['accounts','账号管理'],['sessions','关联会话'],['tokens','Token 统计'],['credits','积分统计'],['settings','设置']]){const b=button(label,()=>{tab=id;render()});b.dataset.tab=id;aside.append(b)}aside.append(el('small','version','v0.1.0 · Trae CN 3.4.30'));const main=el('main');const top=el('header');top.append(el('strong','','多账号管理'),button('刷新',refresh),button('关闭 ×',close));body=el('div','content');main.append(top,body);panel.append(aside,main);dialog.append(panel);root.append(dialog);
  dialog.onkeydown=e=>{if(e.key==='Escape'){e.stopPropagation();close()}if(e.key==='Tab'){const controls=[...panel.querySelectorAll('button:not(:disabled),select:not(:disabled),input:not(:disabled),a[href]')].filter(x=>!x.hidden);const first=controls[0],last=controls.at(-1);if(e.shiftKey&&root.activeElement===first){e.preventDefault();last?.focus()}else if(!e.shiftKey&&root.activeElement===last){e.preventDefault();first?.focus()}}};
 }
 function row(left,right){const n=el('div','row');n.append(el('span','',left),el('strong','',right));return n}
 function render(){nativeMenu?.update();if(!root)return;const accounts=state?.accounts||[],busy=pending||state?.phase!=='idle'||state?.loginPending;
  if(dialog.hidden)return;body.replaceChildren();root.querySelectorAll('[data-tab]').forEach(b=>b.classList.toggle('active',b.dataset.tab===tab));
  body.append(el('h1','',{accounts:'账号管理',sessions:'关联会话',tokens:'Token 统计',credits:'积分统计',settings:'设置'}[tab]));
  if(!state){body.append(el('p','muted','正在连接 Trae 运行时…'));return}
  body.append(el('p','muted',state.phase==='recovery'?'切换恢复待处理':state.loginPending?'等待浏览器登录授权':state.busy?'任务进行中，暂不能切换账号':'账号保存在本机加密库中；切换前检查所有窗口的任务。'));
  if(state.phase==='recovery')body.append(button('恢复原账号',()=>act('recover'),true));
  if(state.loginPending){const cancel=button('取消登录',async()=>{await request({op:'cancelLogin'});await refresh()});cancel.disabled=false;body.append(cancel)}
  if(tab==='accounts'){
   const bar=el('div','toolbar');bar.append(button('＋ 添加账号',()=>act('add'),true),button('保存当前账号',()=>act('capture')),button('全部签到',()=>act('checkinAll')));body.append(bar);
   const grid=el('div','accounts');for(const a of accounts){const box=el('article','account'+(a.id===state.currentId?' current':''));const head=el('div','account-head');head.append(el('span','avatar',name(a).slice(0,1)),el('strong','',name(a)),el('span','badge',a.id===state.currentId?'当前账号':'已保存'));box.append(head,el('div','balance',num(a.usage?.usageLeft)),el('p','muted',a.usage?'官方积分余额 · '+new Date(a.usage.updatedAt).toLocaleString():'尚未读取积分余额'));
    if(a.checkin)box.append(el('p','muted','签到检查（'+new Date(a.checkin.at).toLocaleString()+'）：'+checkinFeedback.detail(a.checkin).replace('今日','当日')));
    const actions=el('div','actions');const switcher=button(a.id===state.currentId?'正在使用':'切换账号',()=>act('switch',{id:a.id}),a.id!==state.currentId);switcher.disabled=busy||state.busy||a.id===state.currentId;actions.append(switcher,button('刷新积分',()=>act('usage',{id:a.id})),button('备注',()=>{const input=el('input');input.value=a.label||a.name;input.maxLength=80;const save=button('保存',()=>act('rename',{id:a.id,label:input.value}));actions.replaceChildren(input,save);input.focus()}),button('移除',()=>{actions.replaceChildren(el('span','','仅移除本地保存的登录态？'),button('确定移除',()=>act('remove',{id:a.id})),button('取消',render))}));box.append(actions);grid.append(box)}body.append(grid);if(!accounts.length)body.append(el('p','empty','登录 Trae 后会自动保存当前账号，也可点击“添加账号”。'));
  }else if(tab==='sessions'){
   body.append(el('p','muted','显示插件启用后从原生窗口观察到的会话。使用原任务标识，不复制或清空数据库。云端任务仍遵守原账号权限。'));
   for(const s of state.sessions||[]){const item=el('div','session');item.append(el('strong','',s.title),el('small','muted',name(accounts.find(a=>a.id===s.accountId))+' · '+s.status),button('继续任务',async()=>{await act('openSession',{id:s.id})}));body.append(item)}if(!state.sessions?.length)body.append(el('div','empty','打开 Trae 任务后，在这里查看关联记录。'));
  }else if(tab==='tokens'||tab==='credits'){
   if(tab==='credits')for(const a of accounts)body.append(row(name(a),num(a.usage?.usageLeft)));
   const records=state.usageRecords||[];body.append(el('p','muted','仅统计插件启用后收到的原生用量事件；未知字段不计为零，不代表完整官方账单。'));
   const grouped=new Map;for(const u of records){const key=u.accountId+'|'+u.model,old=grouped.get(key)||{accountId:u.accountId,model:u.model,total:0,totalKnown:false,credit:0,creditKnown:false};if(Number.isFinite(u.total)){old.total+=u.total;old.totalKnown=true}if(Number.isFinite(u.credit)){old.credit+=u.credit;old.creditKnown=true}grouped.set(key,old)}for(const u of grouped.values())body.append(row(name(accounts.find(a=>a.id===u.accountId))+' · '+u.model,tab==='tokens'?(u.totalKnown?num(u.total)+' Tokens':'未提供 Token 数'):u.creditKnown?num(u.credit):'原生事件未提供积分消耗'));if(!grouped.size)body.append(el('div','empty','暂无已完成任务的用量记录。'));
  }else{
   body.append(el('h3','','外观'));const setting=el('label','row'),check=el('input');check.type='checkbox';check.checked=mask;check.onchange=()=>{mask=check.checked;render()};setting.append(el('span','','账号信息脱敏'),check);body.append(setting,el('h3','','任务保护'),el('p','muted','切换前冻结消息提交、检查所有窗口的运行状态；任务未完成或状态未知时禁止切换。'),el('h3','','存储与升级'),el('code','path',state.dataDir),el('p','muted','源码和加密账号库位于独立目录。升级后运行“安装或修复”；未知构建会停止补丁安装，等待适配。'),el('p','muted','本版本支持 Trae CN 个人账号。模型每日额度没有可靠官方上限时显示未知。'));
  }
 }
 ipc.on(EVENT,async(_event,message)=>{if(!message?.type)return;
  if(message.type==='openSession'){let value={ready:false,busy:false,opened:false};try{const api=globalThis.__trmaTasks;if(api){await api.open(message.sessionId);value={...api.read(),opened:true};close()}}catch{}try{await request({op:'report',probeId:message.id,value})}catch{}return}
  if(['freeze','verify'].includes(message.type)){if(message.type==='freeze')globalThis.__trmaGate=true;let value={ready:false,busy:true};try{const api=globalThis.__trmaTasks;if(api)value=message.type==='freeze'?await api.freeze():await api.verify(message.expected)}catch{}try{await request({op:'report',probeId:message.id,value})}catch{}return}
  if(message.type==='release'){globalThis.__trmaTasks?.release();globalThis.__trmaGate=false;return}
  if(message.type==='changed')void refresh();if(message.type==='notice')notify(message.text);
 });
 commands.registerCommand('traeMultiAccount.bridge',(accessor,value)=>{bindNotifications(accessor);return request(value)});
 commands.registerCommand('traeMultiAccount.openNative',(accessor,page)=>{bindNotifications(accessor);return open(page)});
 const result={open,request,refresh};globalThis.__trmaRenderer=result;
 const start=()=>{ensure();nativeMenu=mountNativeMenu?.({getState:()=>state,refresh,act,open,isPending:()=>pending});void refresh()};document.body?start():document.addEventListener('DOMContentLoaded',start,{once:true});return result;
}
module.exports={mountRenderer};
