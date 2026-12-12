'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict');
const {createRepair}=require('../extension/repair.cjs');
function ui(){const notices=[];return{notices,env:{appRoot:'current-app'},commands:{getCommands:async()=>[]},window:{showInformationMessage:async m=>notices.push({kind:'info',message:m}),showWarningMessage:async m=>notices.push({kind:'warning',message:m})}}}
test('upgrade repair uses the running IDE path and asks for a normal restart without restarting it',async()=>{
 const vscode=ui(),calls=[];const repair=createRepair(vscode,{pluginRoot:'plugin',appRoot:'old-app'},async(...args)=>{calls.push(args);return{status:'repaired',changed:5}});
 await Promise.all([repair(true),repair(true)]);
 assert.equal(calls.length,1);assert.deepEqual(calls[0],['plugin','current-app',{automatic:true}]);
 assert.equal(vscode.notices.length,1);assert.match(vscode.notices[0].message,/重新打开/);
});
test('missing capabilities are shown and a manual retry is possible',async()=>{
 const vscode=ui();let count=0;const repair=createRepair(vscode,{pluginRoot:'plugin'},async()=>{if(++count===1)throw Error('CAPABILITY_MISSING: tasks.mount');return{status:'current'}});
 await repair(true);assert.match(vscode.notices[0].message,/CAPABILITY_MISSING: tasks.mount/);
 vscode.commands.getCommands=async()=>['traeMultiAccount.bridge'];await repair(false);assert.equal(count,2);
});
test('disabled auto repair and another repairing window do not prompt for restart',async()=>{
 for(const outcome of ['disabled','REPAIR_IN_PROGRESS']){const vscode=ui(),repair=createRepair(vscode,{pluginRoot:'plugin'},async()=>{if(outcome==='disabled')return{status:outcome};throw Error(outcome)});await repair(true);assert.equal(vscode.notices.length,0)}
});
