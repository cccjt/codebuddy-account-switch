'use strict';
const plain=value=>String(value??'').replace(/[\r\n\t]+/g,' ').replace(/[\x00-\x1f\x7f\u202a-\u202e\u2066-\u2069]/g,'').replaceAll('$(','＄(').trim();
function createAccountStatus(vscode){
 const item=vscode.window.createStatusBarItem('cbMultiAccount.currentAccount',vscode.StatusBarAlignment.Right,100);
 item.name='CodeBuddy 当前账号与积分';item.command='cbMultiAccount.settings';
 const set=(text,tooltip)=>{item.text=text;item.tooltip=tooltip;item.accessibilityInformation={label:text.replace('$(account) ','')};item.show()};
 set('$(account) 账号读取中…','正在读取当前登录账号');
 return{
  update(state){
   if(!state?.currentId){set('$(account) 未登录','当前未登录 CodeBuddy · 点击打开账号管理');return}
   const account=state.accounts?.find(a=>a.id===state.currentId),full=plain(account?.name||account?.label||'当前账号'),name=Array.from(full).slice(0,24).join('')+(Array.from(full).length>24?'…':'');
   const raw=account?.usage?.usageLeft,n=typeof raw==='number'||typeof raw==='string'&&raw.trim()!==''?Number(raw):NaN;
   const balance=Number.isFinite(n)?n.toLocaleString('zh-CN',{maximumFractionDigits:0}):'—';
   set(`$(account) ${name} · 积分 ${balance}`,`当前账号：${full}\n积分余额：${balance}\n${balance==='—'?'尚未读取积分，可在账号管理刷新。':'官方余额，以最近一次成功刷新为准。'}\n点击打开账号管理`);
  },
  unavailable(){set('$(account) 账号未连接','暂时无法读取当前账号 · 点击打开账号管理')},
  dispose(){item.dispose()}
 };
}
module.exports={createAccountStatus};
