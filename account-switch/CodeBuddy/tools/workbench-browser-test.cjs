'use strict';
const fs=require('node:fs'),path=require('node:path');
const {mountMenu}=require('../runtime/menu.cjs'),{mountWorkbenchMenu}=require('../runtime/workbench-menu.cjs');
const checks=`
const root=document.getElementById('root'),log=document.getElementById('result'),calls=[];
let state={currentId:'a',accounts:[{id:'a',name:'CCC1400',usage:{usageLeft:1033.43}},{id:'b',name:'180****4520',usage:{usageLeft:0}},{id:'expired',name:'过期账号',needsLogin:true}],phase:'idle',busy:false},rejectSwitch=false,failStatus=false;
async function request(r){calls.push(r);if(r.op==='accountStatus'&&failStatus)throw Error('offline');if(r.op==='openManager')return{opened:true};if(r.op==='switch'){if(rejectSwitch)throw Error('BUSY');state={...state,currentId:r.id};document.querySelector('.agents-account-trigger .agents-account-name').textContent=state.accounts.find(a=>a.id===r.id).name}return state}
const template=document.getElementById('menu').outerHTML;function reopen(){document.getElementById('menu')?.remove();root.insertAdjacentHTML('afterbegin',template)}
const wait=async predicate=>{for(let i=0;i<700;i++){if(predicate())return;await new Promise(r=>setTimeout(r,10))}throw Error('timeout')};
let checks=0;function check(value,message){if(!value)throw Error(message);checks++;log.textContent+=message+'\\n'}
(async()=>{log.textContent='';let control=mountWorkbenchMenu({root,request,mountMenu});
 await wait(()=>document.querySelector('select')?.options.length===3);let select=document.querySelector('select');
 check(select.value==='a'&&!select.disabled,'当前账号与下拉选项正确');
 await wait(()=>document.querySelector('.cbma-workbench-balance')?.textContent==='· 积分 1,033');check(true,'左下角账号后显示当前账号整数积分');
 check(select.options[0].textContent==='CCC1400 · 积分 1,033'&&select.options[1].textContent==='180****4520 · 积分 0'&&select.options[2].textContent.includes('积分 —'),'每个账号显示自身整数积分，零余额与未知余额区分');
 state.accounts[0].usage.usageLeft='1133.67';await wait(()=>select.options[0].textContent==='CCC1400 · 积分 1,134');check(select.value==='a','积分刷新后更新选项，保持当前账号');
 check(document.querySelector('.cbma-workbench-balance').textContent==='· 积分 1,134','余额更新同步到左下角');
 state.accounts[1].usage.usageLeft=null;await wait(()=>select.options[1].textContent==='180****4520 · 积分 —');check(select.options[0].textContent.endsWith('1,134'),'未知余额不显示为零，也不串用其他账号积分');
 check(select.options[2].disabled,'过期账号不可选');
 check(document.querySelector('.cbma-manage').textContent==='多账号设置','右侧显示多账号设置');
 document.querySelector('.cbma-manage').click();await wait(()=>calls.some(r=>r.op==='openManager'));check(true,'设置按钮调用固定账号管理入口');
 select.value='b';select.dispatchEvent(new Event('change'));await wait(()=>state.currentId==='b'&&!select.disabled);check(select.value==='b','切换成功后显示新账号');
 await wait(()=>document.querySelector('.cbma-workbench-balance')?.textContent==='· 积分 —');check(true,'切换到未知余额账号不残留上一账号积分');
 state={...state,busy:true};reopen();await wait(()=>document.querySelector('select')?.options.length===3);check(document.querySelector('select').disabled,'任务未完成时禁止切换');
 state={...state,busy:false};reopen();await wait(()=>document.querySelector('select')?.options.length===3);select=document.querySelector('select');rejectSwitch=true;select.value='a';select.dispatchEvent(new Event('change'));await wait(()=>!document.querySelector('.cbma-workbench-error').hidden&&!select.disabled);check(select.value==='b','后端拒绝切换时恢复当前账号并显示原因');
 rejectSwitch=false;for(let i=0;i<3;i++){reopen();await wait(()=>document.querySelector('select')?.options.length===3)}check(document.querySelectorAll('select').length===1&&document.querySelectorAll('.cbma-manage').length===1,'重复打开菜单不产生重复入口');
 document.getElementById('menu').remove();state.accounts[1].usage.usageLeft=0;await wait(()=>document.querySelector('.cbma-workbench-balance')?.textContent==='· 积分 0');check(true,'菜单关闭时也同步缓存余额，零积分正常显示');
 failStatus=true;document.querySelector('.agents-account-trigger .agents-account-name').textContent='重新连接';await wait(()=>document.querySelector('.cbma-workbench-balance')?.textContent==='· 积分 —');check(true,'连接失败清除过期余额');
 failStatus=false;state={...state,currentId:'a'};document.querySelector('.agents-account-trigger .agents-account-name').textContent='CCC1400';await wait(()=>document.querySelector('.cbma-workbench-balance')?.textContent==='· 积分 1,134');check(true,'重新连接后恢复正确账号余额');
 control.dispose();check(!document.querySelector('select')&&!document.querySelector('.cbma-manage')&&!document.querySelector('.cbma-workbench-balance'),'销毁时移除入口和监听');
 reopen();control=mountWorkbenchMenu({root,request,mountMenu});await wait(()=>document.querySelector('select')?.options.length===3);log.textContent='PASS '+checks+' 项（模拟账号）\\n'+log.textContent;
})().catch(e=>{log.textContent='FAIL '+e.message;console.error(e)});
`;
const html=`<!doctype html><meta charset="utf-8"><title>工作台账号入口验证</title><style>body{margin:0;background:#202020;color:#d0d0d0;font:14px 'Segoe UI',sans-serif;--vscode-menu-background:#282828;--vscode-menu-foreground:#ddd}#root{box-sizing:border-box;padding:18px 12px;width:360px;min-height:420px;background:#262626}.agents-account-menu{padding:14px;background:#282828;border:1px solid #444;border-radius:18px}.agents-account-header{padding-bottom:12px;font-weight:600}.row{padding:17px 4px;border-top:1px solid #393939}.row span{float:right}footer{padding:12px 10px;display:flex;gap:8px;background:#f2f3f4;color:#31516f}.agents-account-trigger{display:flex;align-items:center;gap:6px;min-width:0;flex:1;border:0;background:transparent;color:inherit;text-align:left;font:13px Segoe UI;cursor:pointer}.agents-account-name{min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;flex:1}.agents-account-settings{border:0;background:transparent;color:inherit}.agents-account-avatar{font-size:24px}#result{font:12px/1.7 monospace;padding:0 20px;white-space:pre-wrap}</style><div id="root"><div id="menu" class="agents-account-menu"><div class="agents-account-header"><span class="agents-account-name">CCC1400</span></div><div class="row">♙　体验版<span>升级</span></div><div class="row">✧　积分余额<span>1,033</span></div><div class="row">语言<span>中文(简体)　English</span></div><div class="row">帮助与反馈</div><div class="row">检查更新</div><div class="row">退出登录</div></div><footer class="agents-account"><button class="agents-account-trigger"><span class="agents-account-avatar">◉</span><span class="agents-account-name">CCC1400</span></button><button class="agents-account-settings" aria-label="设置">⚙</button></footer></div><pre id="result">Running…</pre><script>const mountMenu=(${mountMenu.toString()}),mountWorkbenchMenu=(${mountWorkbenchMenu.toString()});${checks}</script>`;
fs.writeFileSync(path.join(__dirname,'../tests/workbench-browser.html'),html);console.log('Generated workbench browser fixture');
