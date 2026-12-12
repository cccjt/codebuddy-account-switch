'use strict';
// Native account broadcasts reset and asynchronously reload renderer stores.
// Keep admission frozen until every window has passed continuously, or time out.
async function waitForVerification(read,expected,{
 timeoutMs=10000,settleMs=750,intervalMs=150,now=Date.now,
 sleep=ms=>new Promise(resolve=>setTimeout(resolve,ms))
}={}){
 const deadline=now()+timeoutMs;let stableSince=null,reports=[];
 while(true){
  reports=await read();
  const valid=reports.length>0&&reports.every(x=>x.ready&&!x.busy&&x.frozen&&x.identity===expected&&x.historyOk===true);
  if(valid){stableSince??=now();if(now()-stableSince>=settleMs)return reports}else stableSince=null;
  const remaining=deadline-now();if(remaining<=0){
   const error=Error('HISTORY_VERIFY_FAILED');
   error.verification=reports.map(x=>({ready:!!x.ready,busy:!!x.busy,frozen:!!x.frozen,identityMatches:x.identity===expected,historyOk:x.historyOk===true}));
   throw error;
  }
  await sleep(Math.min(intervalMs,remaining));
 }
}
module.exports={waitForVerification};
