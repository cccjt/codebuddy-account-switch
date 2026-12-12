'use strict';
// Serialized into the renderer; keep this factory independent of Node modules.
function createCheckinFeedback(){
 function reason(r){
  if(r.error==='RELOGIN_REQUIRED')return'登录态已过期，请重新登录';
  if(r.httpStatus===429)return'请求过于频繁，请稍后重试（HTTP 429）';
  if(Number.isInteger(r.httpStatus)&&r.httpStatus>=100&&r.httpStatus<=599)return'官方接口请求失败（HTTP '+r.httpStatus+'）';
  if(Number.isFinite(r.businessCode))return'官方拒绝签到（错误码 '+r.businessCode+'）';
  return{NETWORK_ERROR:'网络请求失败，请检查网络后重试',REQUEST_TIMEOUT:'请求超时，请稍后重试',API_PROTOCOL:'官方返回格式无法识别',API_REJECTED:'官方拒绝此次签到请求',RUNTIME_UNAVAILABLE:'签到接口尚未就绪，请稍后重试',ACCOUNT_NOT_FOUND:'账号已移除',ACCOUNT_TYPE_UNSUPPORTED:'此账号类型不支持签到',INVALID_SESSION:'保存的登录信息无效，请重新添加账号',TARGET_IDENTITY_MISMATCH:'登录信息与账号不匹配，请重新添加账号'}[r.error]||'操作异常，请稍后重试';
 }
 function detail(r){
  if(r.state==='claimed')return'签到成功'+(r.balanceUpdated?'，积分已刷新':'；积分刷新失败，请稍后刷新积分');
  if(r.state==='already')return'今日已签到，无需重复签到'+(r.balanceUpdated?'，积分已刷新':'；积分刷新失败，请稍后刷新积分');
  if(r.state==='inactive')return r.reason==='unavailable'?'无需签到（官方返回活动不可用，错误码 9090）':'无需签到（官方未开放签到）';
  if(r.state==='uncertain')return'结果待确认：'+reason(r)+'；领取请求可能已送达，暂不能确认是否到账';
  return'签到失败：'+reason(r);
 }
 function label(account,index=0){return String(account?.phone||account?.label||account?.name||'账号 '+(index+1)).replace(/[\r\n\t]/g,' ').slice(0,80)}
 function summary(results,accounts=[]){
  if(!results.length)return{message:'没有已保存的账号，请先添加账号。',severity:1};
  const counts={claimed:0,already:0,inactive:0,failed:0,uncertain:0};
  for(const r of results)counts[Object.hasOwn(counts,r.state)?r.state:'failed']++;
  const names={claimed:'成功',already:'今日已签到',inactive:'无需签到',failed:'失败',uncertain:'待确认'};
  const headline='签到结果：'+Object.entries(counts).filter(([,count])=>count).map(([key,count])=>names[key]+' '+count+' 个').join('，');
  const rows=results.map((r,i)=>label(accounts.find(a=>a.id===r.id),i)+'：'+detail(r));
  return{message:headline+'\n'+rows.join('\n'),severity:counts.failed||counts.uncertain?2:1};
 }
 return{detail,summary,label};
}
module.exports={createCheckinFeedback};
