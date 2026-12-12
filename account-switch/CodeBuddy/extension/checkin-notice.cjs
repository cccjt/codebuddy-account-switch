'use strict';
function checkinNotice(result){
 if(!result||!['claimed','already','failed','total'].every(k=>Number.isInteger(result[k])&&result[k]>=0))return null;
 const {claimed,already,failed,total}=result;
 let message=claimed?`WorkBuddy 签到成功：${claimed} 个账号`:
  already?`WorkBuddy：${already} 个账号今日已签到，无新增奖励`:
  total?'WorkBuddy：本次没有成功签到的账号':'WorkBuddy：暂无可签到账号';
 if(claimed&&result.creditKnown&&Number.isFinite(result.credit))message+=`，获得 ${result.credit.toLocaleString('zh-CN',{maximumFractionDigits:0})} 积分`;
 if(claimed&&already)message+=`；已签到 ${already} 个账号`;
 if(failed)message+=`；未完成 ${failed} 个账号，请在账号管理查看原因`;
 const pending=Number.isInteger(result.balancePending)&&result.balancePending>0?result.balancePending:0;
 if(pending)message+=`；${pending} 个账号余额待刷新，可在账号管理重试`;
 return{message:message+'。',warning:failed>0||pending>0};
}
module.exports={checkinNotice};
