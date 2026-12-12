'use strict';
const defaults={theme:'system',maskAccounts:true,showSessions:true,range:30,refreshSeconds:30};
function preferences(value={}){return{theme:['system','light','dark'].includes(value.theme)?value.theme:defaults.theme,maskAccounts:typeof value.maskAccounts==='boolean'?value.maskAccounts:true,showSessions:typeof value.showSessions==='boolean'?value.showSessions:true,range:[0,1,7,30,365].includes(value.range)?value.range:30,refreshSeconds:[0,30,60,300].includes(value.refreshSeconds)?value.refreshSeconds:30};}
module.exports={preferences,defaults};
