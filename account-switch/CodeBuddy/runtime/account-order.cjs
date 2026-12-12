'use strict';
// savedAt is mutable. Persist a separate insertion sequence and first-added time.
// Legacy stores have no first-added time: retain their current order, never infer
// it from a later token refresh or account switch.
function ensureAccountOrder(accounts){
 const valid=n=>Number.isSafeInteger(n)&&n>=0;
 let next=accounts.reduce((max,a)=>valid(a.addedOrder)?Math.max(max,a.addedOrder+1):max,0);
 const seen=new Set;
 for(const a of accounts){
  if(!valid(a.addedOrder)||seen.has(a.addedOrder))a.addedOrder=next++;
  seen.add(a.addedOrder);
  if(!Number.isFinite(a.addedAt))a.addedAt=null;
 }
 accounts.sort((a,b)=>a.addedOrder-b.addedOrder);
 return accounts;
}
module.exports={ensureAccountOrder};
