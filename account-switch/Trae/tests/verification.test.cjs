'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict');
const {waitForVerification}=require('../runtime/verification.cjs');
const good=()=>[{ready:true,busy:false,frozen:true,identity:'b',historyOk:true}];
function clock(){let time=0;return{now:()=>time,sleep:async ms=>{time+=ms},timeoutMs:1000,settleMs:300,intervalMs:100}}
test('briefly valid state is not enough while native cache is resetting',async()=>{
 const options=clock();let calls=0;
 await waitForVerification(async()=>{calls++;return calls===2?[{...good()[0],historyOk:false}]:good()},'b',options);
 assert.ok(calls>=6);assert.ok(options.now()>=500);
});
test('persistent missing history, wrong identity, busy, unfrozen and empty windows never pass',async()=>{
 for(const change of [{historyOk:false},{identity:'a'},{busy:true},{frozen:false},{ready:false},null]){
  const options=clock();await assert.rejects(waitForVerification(async()=>change?[{...good()[0],...change}]:[],'b',options),/HISTORY_VERIFY_FAILED/);
  assert.equal(options.now(),1000);
 }
});
