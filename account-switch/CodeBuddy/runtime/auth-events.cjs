'use strict';
// The native provider has a single active account. Replace its session and emit
// removals before additions so workbench account caches cannot retain old users.
function replaceSession(provider,next){
 const previous=provider.sessions||[],same=previous.find(s=>s.id===next.id&&s.account.id===next.account.id);
 provider.sessions=[next];
 const removed=previous.filter(s=>s.account.id!==next.account.id||s.id!==next.id);
 const changed=same&&(same.accessToken!==next.accessToken||same.account.label!==next.account.label||JSON.stringify(same.scopes)!==JSON.stringify(next.scopes))?[next]:[];
 const added=same?[]:[next];
 if(removed.length||changed.length||added.length)provider._onDidChangeSessions.fire({removed,added,changed});
}
module.exports={replaceSession};
