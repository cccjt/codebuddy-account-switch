'use strict';
function normalizeUsage(raw){
 if(!raw||typeof raw!=='object')throw Error('API_PROTOCOL');if(raw.code!==undefined&&raw.code!==0)throw Error('API_REJECTED');
 const finite=x=>typeof x==='number'&&Number.isFinite(x)&&x>=0?x:null;
 const packs=Array.isArray(raw.user_entitlement_pack_list)?raw.user_entitlement_pack_list:[];
 const models=packs.map(p=>({name:String(p.entitlement_base_info?.name||p.entitlement_base_info?.entitlement_name||'套餐额度'),used:finite(p.usage?.credits_amount),limit:finite(p.entitlement_base_info?.quota?.credits_limit)})).filter(p=>p.used>0);
 return{usageLeft:finite(raw.total_balance),updatedAt:Date.now(),models,source:'official',isCreditsBilling:raw.is_credits_billing===true};
}
function checkinResponse(raw){
 if(!raw||typeof raw!=='object'||Array.isArray(raw))throw Error('API_PROTOCOL');
 // Same business-code contract as Trae's native Yv/fwe check-in parser:
 // an object with no code is a successful HTTP 200 claim response.
 if(Object.prototype.hasOwnProperty.call(raw,'code')){
  if(!Number.isFinite(raw.code))throw Error('API_PROTOCOL');
  if(raw.code!==0){const e=Error(raw.code===1002?'RELOGIN_REQUIRED':'API_REJECTED');e.businessCode=raw.code;throw e}
 }
 return raw;
}
function checkinStatus(raw){
 try{checkinResponse(raw)}catch(e){if(e.businessCode===9090)return{state:'inactive',reason:'unavailable',businessCode:9090};throw e}
 if(raw.checked_in===true||raw.did_checked_in===true)return{state:'already'};
 if(raw.enable===false)return{state:'inactive',reason:'disabled'};
 if(raw.enable===true&&raw.checked_in===false)return{state:'available'};
 throw Error('API_PROTOCOL');
}
async function runCheckin(api){
 let result=checkinStatus(await api.status());
 if(result.state==='available'){
  try{checkinResponse(await api.claim());result={state:'claimed'}}catch(error){
   let after;try{after=checkinStatus(await api.status())}catch{}
   if(after&&['already','inactive'].includes(after.state))result=after;
   else if(error.businessCode===9090)result={state:'inactive',reason:'unavailable',businessCode:9090};
   else if(['NETWORK_ERROR','REQUEST_TIMEOUT'].includes(error.message))result={state:'uncertain',error:error.message};
   else throw error;
  }
 }
 let usage;if(['claimed','already'].includes(result.state)){try{usage=await api.refresh()}catch{}}
 return{...result,at:Date.now(),balanceUpdated:!!usage,usage};
}
module.exports={normalizeUsage,runCheckin};
