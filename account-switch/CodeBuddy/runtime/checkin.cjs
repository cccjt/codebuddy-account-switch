'use strict';
const {validateSession}=require('./vault.cjs');
const {randomUUID}=require('node:crypto');
const DAY=86400000,OFFSET=8*3600000,COOLDOWN=10*60000;
const dayKey=now=>new Date(now+OFFSET).toISOString().slice(0,10);
const nextDayDelay=now=>DAY-((now+OFFSET)%DAY)+5000;
const done=state=>state==='claimed'||state==='already';
const PROTOCOL='workbuddy-v1';
const businessStates={1001:'already',1002:'ineligible',1003:'ended'};
function checkinError({phase,httpStatus,serverCode,deviceAttached=false,reason}){
 const expired=httpStatus===401||serverCode===401;
 return Object.assign(Error(expired?'CHECKIN_EXPIRED':'CHECKIN_FAILED'),{
  phase,deviceAttached,...Number.isInteger(httpStatus)&&{httpStatus},...Number.isInteger(serverCode)&&{serverCode},
  reason:reason||(expired?'expired':httpStatus===403?'rejected':httpStatus===429?'rate_limited':httpStatus===404?'unsupported':serverCode!==undefined?'server':'network')
 });
}

// WorkBuddy 5.12.3 protocol adapter. Device proof comes from the native SDK;
// account identity is always explicit, and shared transport defaults are not changed.
function createCheckinApi(client,{getDeviceHeaders=async()=>({})}={}){
 const headers=auth=>Object.fromEntries(Object.entries(client.getEnterpriseHeaders(auth)).filter(([key])=>!/^x-(enterprise|tenant)-id$/i.test(key)));
 async function request(session,route){
  validateSession(session);await client.ensureInitialized();
  const phase=route==='daily-checkin'?'claim':'status';
  const transport=client.client,endpoint=transport.defaults?.baseURL||client.endpoint;
  if(endpoint&&new URL(endpoint).origin!=='https://copilot.tencent.com')throw checkinError({phase,reason:'unsupported'});
  const device={};
  try{const result=await getDeviceHeaders();for(const key of ['X-Device-Token','X-Device-Token-Error']){
   const value=result?.[key];if(typeof value==='string'&&value.length>0&&value.length<=16384&&/^[\x20-\x7E]+$/.test(value))device[key]=key.endsWith('Error')?value.slice(0,64):value;
  }}catch{}
  const deviceAttached=!!device['X-Device-Token'];let r;
  try{
   r=await transport.post('/v2/billing/meter/'+route,{}, {baseURL:'https://copilot.tencent.com',timeout:30000,maxRedirects:0,headers:{...headers(session.auth),...device,
    'User-Agent':`${client.userAgent||'CodeBuddy'} workbuddy/5.12.3 CodeBuddyMultiAccount/0.3.21`,
    Authorization:'Bearer '+session.auth.accessToken,'X-User-Id':session.account.uid}});
  }catch(e){throw checkinError({phase,deviceAttached,httpStatus:e?.response?.status,serverCode:e?.response?.data?.code})}
  const code=r?.data?.code,inner=r?.data?.data;
  const serverCode=code===0&&Number.isInteger(inner?.code)&&inner.code!==0?inner.code:code;
  if(Object.hasOwn(businessStates,serverCode))return{state:businessStates[serverCode]};
  if(serverCode!==0)throw checkinError({phase,deviceAttached,httpStatus:r?.status,serverCode});
  return{data:inner,deviceAttached};
 }
 return{
  async status(s){const r=await request(s,'checkin-activity-status');if(r.state)return{state:r.state};if(r.data?.today_checked_in===true)return{state:'already'};if(r.data?.active===false)return{state:'inactive'};return r.data?.active===true&&r.data?.today_checked_in===false?{state:'unclaimed'}:{state:'unknown',phase:'status',deviceAttached:r.deviceAttached,reason:'response'}},
  async claim(s){const r=await request(s,'daily-checkin');if(r.state)return{state:r.state};const credit=typeof r.data?.credit==='number'||typeof r.data?.credit==='string'&&r.data.credit.trim()!==''?Number(r.data.credit):NaN;return Number.isFinite(credit)&&credit>=0?{state:'claimed',credit}:{state:'unknown',phase:'claim',deviceAttached:r.deviceAttached,reason:'response'}},
  async usage(s){
   validateSession(s);await client.ensureInitialized();
   const scoped=Object.create(client);scoped.getEnterpriseHeaders=headers;
   return client.getAccountUsage.call(scoped,s.auth,s.account);
  }
 };
}
class BatchCheckin{
 constructor({vault,api,now=Date.now,onBalance=async()=>{},onComplete=()=>{},wait=ms=>new Promise(resolve=>setTimeout(resolve,ms))}){Object.assign(this,{vault,api,now,onBalance,onComplete,wait});this.inFlight=null;this.again=false;this.force=false;}
 get running(){return!!this.inFlight}
 run({force=false}={}){
  this.again=true;this.force=this.force||force;
  if(this.inFlight)return this.inFlight;
  this.inFlight=(async()=>{
   const results=new Map();
   while(this.again){this.again=false;const retry=this.force;this.force=false;
    for(const account of await this.vault.list()){
     const result=await this.process(account,retry);
     if(result){const previous=results.get(account.id);results.set(account.id,previous?.state==='claimed'?{...previous,balanceUpdated:result.balanceUpdated}:result)}
    }
   }
   const rows=[...results.values()],claimed=rows.filter(r=>r.state==='claimed'),already=rows.filter(r=>r.state==='already').length;
   const summary={id:randomUUID(),total:rows.length,claimed:claimed.length,already,failed:rows.length-claimed.length-already,credit:claimed.reduce((sum,r)=>sum+(Number.isFinite(r.credit)?r.credit:0),0),creditKnown:claimed.every(r=>Number.isFinite(r.credit))};
   summary.balancePending=rows.filter(r=>done(r.state)&&!r.balanceUpdated).length;
   this.onComplete(summary);return summary;
  })().finally(()=>{this.inFlight=null});return this.inFlight;
 }
 async balance(id,session,result){
  result.balanceUpdated=false;
  for(let attempt=0;attempt<3;attempt++){
   if(attempt)await this.wait(attempt*1000);
   try{
    const usage=await this.api.usage(session);
    if(!usage||usage.usageLeft==null)continue;
    if(!await this.vault.mark(id,{usage}))return;
    result.balanceUpdated=true;
    try{await this.onBalance(id,usage)}catch{}
    break;
   }catch{}
  }
  await this.vault.mark(id,{checkin:result});
 }
 async process(account,force){
  const id=account.id,at=this.now(),day=dayKey(at),previous=account.checkin;
  if(previous?.protocol===PROTOCOL&&previous?.day===day&&done(previous.state)){
   const result={...previous};
   if(force&&!result.balanceUpdated){try{await this.balance(id,await this.vault.get(id),result)}catch{}}
   return{state:'already',balanceUpdated:result.balanceUpdated};
  }
  if(!force&&previous?.protocol===PROTOCOL&&previous?.day===day&&at-previous.at<COOLDOWN)return{state:previous.state};
  let session;try{session=await this.vault.get(id)}catch(e){if(e.code==='ENOENT'||e.message==='ACCOUNT_NOT_FOUND')return;throw e}
  const result={day,at,state:'checking',protocol:PROTOCOL};
  if(!await this.vault.mark(id,{checkin:result},session.auth.accessToken)){this.again=true;return}
  try{
   validateSession(session);
   if(Number(session.auth.expiresAt)>0&&Number(session.auth.expiresAt)<=at)result.state='expired';
   else{
    let status=await this.api.status(session);
    if(status.state==='unclaimed')status=await this.api.claim(session);
    result.state=['claimed','already','inactive','ineligible','ended','unknown'].includes(status?.state)?status.state:'unknown';
    for(const key of ['phase','reason','deviceAttached'])if(status[key]!==undefined)result[key]=status[key];
    if(Number.isFinite(status.credit)&&status.credit>=0)result.credit=status.credit;
   }
  }catch(e){result.state=e.message==='CHECKIN_EXPIRED'?'expired':'failed';for(const key of ['phase','reason','httpStatus','serverCode','deviceAttached'])if(e[key]!==undefined)result[key]=e[key]}
  // Persist confirmed success before attempting the independent balance request.
  if(!await this.vault.mark(id,{checkin:result},done(result.state)?undefined:session.auth.accessToken)){this.again=true;return}
  if(done(result.state))await this.balance(id,session,result);
  return result;
 }
}
function scheduleDaily(trigger,{now=Date.now,setTimer=setTimeout,clearTimer=clearTimeout,powerMonitor}={}){
 let timer,disposed=false;
 const arm=()=>{clearTimer(timer);timer=setTimer(()=>{if(disposed)return;trigger();arm()},nextDayDelay(now()));timer?.unref?.()};
 const resume=()=>{if(!disposed){trigger();arm()}};
 arm();powerMonitor?.on('resume',resume);
 return()=>{disposed=true;clearTimer(timer);powerMonitor?.removeListener('resume',resume)};
}
module.exports={BatchCheckin,createCheckinApi,dayKey,nextDayDelay,scheduleDaily};
