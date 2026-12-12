'use strict';
async function openManager(windows,context,cancellation){
 // Agents draft hosts cannot load user extensions and must remain hidden.
 const isEditor=w=>!w.isAgentManagerWindow&&!w.wasHiddenOnCreate&&!w.config?.builtinExtensionsOnly;
 let target=windows.getWindows().find(isEditor);
 if(!target)target=(await windows.openEmptyWindow({context})).find(isEditor);
 if(!target)throw Error('RUNTIME_UNAVAILABLE');
 target.focus();target.sendWhenReady('vscode:runAction',cancellation,{id:'cbMultiAccount.settings',from:'CodeBuddy.MultiAccount'});
 return{opened:true};
}
module.exports={openManager};
