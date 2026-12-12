'use strict';
const path=require('node:path');
function createRepair(vscode,location,maintainer){
 let pending,automaticDone=false;
 return function repair(automatic=false){
  if(pending)return pending;if(automatic&&automaticDone)return Promise.resolve();
  automaticDone=true;
  pending=(async()=>{
   try{
    const maintain=maintainer||require(path.join(location.pluginRoot,'tools/maintenance.cjs')).maintain;
    const result=await maintain(location.pluginRoot,vscode.env.appRoot||location.appRoot,{automatic});
    if(result.status==='disabled')return result;
    const connected=(await vscode.commands.getCommands(true)).includes('traeMultiAccount.bridge');
    if(result.status==='repaired'||!connected)await vscode.window.showInformationMessage('Trae 多账号原生接入已准备好。请在任务结束后正常退出所有 Trae 窗口并重新打开，以加载接入。');
    else if(!automatic)await vscode.window.showInformationMessage('Trae 多账号接入检查通过，无需修复。');
    return result;
   }catch(e){
    if(e.message==='REPAIR_IN_PROGRESS')return{status:'busy'};
    await vscode.window.showWarningMessage('Trae 多账号自动接入未完成：'+e.message+'。可运行“Trae：检查或修复多账号接入”重试。');
    return{status:'failed',error:e.message};
   }
  })().finally(()=>{pending=undefined});
  return pending;
 };
}
module.exports={createRepair};
