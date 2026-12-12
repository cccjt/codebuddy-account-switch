'use strict';
// Discover relationships in the installed bundles, never version/build numbers.
const ID='[A-Za-z_$][\\w$]*',EXPR=ID+'(?:\\.'+ID+')*';
const escape=s=>s.replace(/[.*+?^${}()|[\]\\]/g,'\\$&');
function unique(source,pattern,label,project=m=>m.slice(1)){
 const matches=[...source.matchAll(new RegExp(pattern,'gm'))],values=new Map(matches.map(m=>[JSON.stringify(project(m)),{match:m,value:project(m)}]));
 if(values.size!==1)throw Error(`${values.size?'CAPABILITY_AMBIGUOUS':'CAPABILITY_MISSING'}: ${label}`);
 return [...values.values()][0];
}
function once(source,pattern,label){const result=unique(source,pattern,label);if([...source.matchAll(new RegExp(pattern,'gm'))].length!==1)throw Error(`CAPABILITY_AMBIGUOUS: ${label}`);return result.match}
function discoverMain(source){
 const auth=once(source,'registerListeners\\(\\)\\{this\\.logService\\.info\\("\\[MainICubeAuthManagementService\\] registerListeners"\\),('+ID+')\\.handle\\(('+ID+')\\.SANDBOX_TO_MAIN_INVOKE_GET_USER_INFO','main.auth');
 const ent=once(source,'('+ID+')\\.handle\\(('+ID+')\\.SANDBOX_TO_MAIN_INVOKE_FETCH_CHECKIN_CREDITS_STATUS,\\(\\)=>this\\.fetchCheckinCreditsStatus\\(\\)\\)','main.entitlement');
 const ug=unique(source,'this\\.bootService\\.getApi\\(('+ID+')\\.ugApi,','main.ugApi').value[0];
 return{authAnchor:auth[0].slice(0,auth[0].indexOf('),')+1),ipc:auth[1],entitlementAnchor:ent[0],ug};
}
function discoverWorkbench(source){
 const [ipc,keys]=unique(source,'('+ID+')\\.invoke\\(('+ID+')\\.SANDBOX_TO_MAIN_INVOKE_GET_USER_INFO\\)','workbench.auth').value;
 const commands=once(source,'('+ID+')\\.registerCommand\\("noop",\\(\\)=>\\{\\}\\)','workbench.commands')[1];
 const notifications=once(source,'('+ID+')='+ID+'\\("notificationService"\\)','workbench.notifications')[1];
 const anchor=once(source,'^//# sourceMappingURL=[^\\r\\n]+$','workbench.bootstrap');
 return{ipc,keys,commands,notifications,anchor:anchor[0]};
}
function discoverTasks(source){
 const entry=once(source,'bootstrapApplicationContainer:function\\(','tasks.bootstrap');
 const body=source.slice(entry.index,entry.index+18000);
 const anchor=once(body,'let ('+ID+')=('+ID+')\\.resolve\\(('+ID+')\\.('+ID+')\\);if\\(!('+ID+')\\.IS_SOLO_LITE_WINDOW\\)','tasks.mount');
 const [,logger,container,namespace]=anchor;
 const selection=once(body,'getCurrentSessionId:\\(\\)=>\\(('+ID+')\\.isV2Enabled\\(\\)\\?('+EXPR+')\\.getState\\(\\)\\.currentSessionId:('+ID+')\\.getState','tasks.current');
 const [apiVar,current,storeVar]=selection.slice(1);
 const busy=unique(body,'\\[('+EXPR+')\\.Running,[^\\[\\]]+\\]\\.includes\\(('+ID+')\\.getRunningStatus\\(','tasks.busy').value;
 const resolve=name=>unique(body.slice(0,selection.index),escape(name)+'='+ID+'\\.resolve\\(('+EXPR+')\\)','tasks.resolve.'+name).value[0];
 const modern=unique(body,'getSessions:\\(\\)=>('+ID+')\\.sessionStore\\.allSessions\\.get\\(\\)','tasks.modern').value[0];
 const guards=source.slice(Math.max(0,entry.index-5000),entry.index);
 const states=(prefix,label)=>{const member=escape(prefix)+'\\.'+ID;return unique(guards,'new Set\\(\\[('+member+'(?:,'+member+')*)\\]\\)',label).value[0]};
 const legacyStates=states(busy[0],'tasks.legacyBusySet'),modernStates=states(modern+'.SessionStatus','tasks.modernBusySet');
 const legacy=unique(source,'sessionService:'+ID+'\\.resolve\\(('+escape(namespace)+'\\.'+ID+')\\)','tasks.legacy').value[0];
 const sessionEnum=unique(source,'\\.('+ID+')\\.InProgress&&[^;{}]{0,100}\\.\\1\\.WaitingForYourResponse','tasks.legacyStatus').value[0];
 return{anchor:anchor[0],logger,container,legacy,store:resolve(storeVar),running:resolve(busy[1]),api:resolve(apiVar),current,modern,legacyStatus:namespace+'.'+sessionEnum,legacyBusy:busy[0],legacyStates,modernStates};
}
module.exports={discoverMain,discoverWorkbench,discoverTasks,once};
