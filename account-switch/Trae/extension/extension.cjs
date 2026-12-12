'use strict';
const vscode=require('vscode'),fs=require('node:fs/promises'),path=require('node:path');
async function activate(context){
 let location={};try{location=JSON.parse(await fs.readFile(path.join(context.extensionPath,'location.json'),'utf8'))}catch{}
 const resolved={pluginRoot:location.pluginRoot||path.join(context.extensionPath,'plugin'),appRoot:vscode.env?.appRoot||location.appRoot};
 const repair=require('./repair.cjs').createRepair(vscode,resolved);
 context.subscriptions.push(vscode.commands.registerCommand('traeMultiAccount.repair',()=>repair(false)));
 void repair(true);
 const request=async value=>{const r=await vscode.commands.executeCommand('traeMultiAccount.bridge',value);if(r===undefined)throw Error('原生接入未加载');return r};
 const open=page=>vscode.commands.executeCommand('traeMultiAccount.openNative',page).then(undefined,()=>repair(false));
 context.subscriptions.push(vscode.commands.registerCommand('traeMultiAccount.settings',()=>open('accounts')),vscode.commands.registerCommand('traeMultiAccount.usage',()=>open('credits')),vscode.commands.registerCommand('traeMultiAccount.pick',async()=>{try{const s=await request({op:'state'});const choice=await vscode.window.showQuickPick(s.accounts.map(a=>({label:String(a.label||a.name),description:a.id===s.currentId?'当前账号':'',id:a.id})),{placeHolder:'选择账号；任务运行中禁止切换'});if(choice&&choice.id!==s.currentId){await request({op:'switch',id:choice.id});void vscode.window.showInformationMessage('账号已切换')}}catch(e){void vscode.window.showWarningMessage('切换未完成，请在多账号管理中查看任务状态。')}}));
 const item=vscode.window.createStatusBarItem(vscode.StatusBarAlignment.Right,100);item.name='Trae 当前账号';item.command='traeMultiAccount.settings';context.subscriptions.push(item);
 let running=false;const update=async()=>{if(running)return;running=true;try{const s=await request({op:'state'}),a=s.accounts.find(a=>a.id===s.currentId),plain=x=>String(x||'未登录').replace(/[\r\n\t]/g,' ').replaceAll('$(','＄(');item.text='$(account) '+plain(a?.label||a?.name)+' · '+(Number.isFinite(a?.usage?.usageLeft)?Math.floor(a.usage.usageLeft).toLocaleString():'—');item.tooltip='当前 Trae 账号与积分 · 点击管理'}catch{item.text='$(account) 多账号';item.tooltip='原生接入未连接 · 点击管理'}finally{running=false;item.show()}};
 void update();const timer=setInterval(update,5000);context.subscriptions.push({dispose:()=>clearInterval(timer)});
}
module.exports={activate};
