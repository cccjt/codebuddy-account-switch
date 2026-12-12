'use strict';
const local=require('./local-quota.cjs'),attribution=require('./attribution.cjs');
const marker='__cbma_local_quota_v1__';
const identity=u=>typeof u?.userId==='string'&&u.userId?JSON.stringify([u.userId,u.enterpriseId||'']):null;
async function read({models,getUserInfo,fetchOfficial,dataDir,readLocal=local.read,observeLocal=local.observe}){
 const ids=Array.isArray(models)?models.filter(id=>typeof id==='string'&&id!==marker):[],enrich=Array.isArray(models)&&models.includes(marker);
 let user;try{user=await getUserInfo()}catch(e){if(enrich)throw e}
 const key=identity(user),getIdentity=async()=>identity(await getUserInfo());
 if(enrich){if(!key)throw Error('QUOTA_LOGIN_REQUIRED');return readLocal({identity:key,accountId:user.userId,getIdentity,models:ids,fetchOfficial:()=>fetchOfficial(ids),dataDir})}
 const result=await fetchOfficial(ids);
 if(key)try{await observeLocal({identity:key,accountId:user.userId,getIdentity,result,dataDir})}catch{/* Observation must not affect ordinary official calls. */}
 return result;
}
function capture(host){
 try{const a=host?.inputs?.authSource?.currentSessionSubject?.getValue()?.account,b=host?.accountProvisioner?.lastProvisioned?.binding;
  if(typeof a?.uid!=='string'||!a.uid||b?.id!==a.uid||(b.organizationId||'')!==(a.enterpriseId||''))return null;
  return{accountId:a.uid,identity:JSON.stringify([b.id,b.organizationId||'',b.authMethodId||'',b.credentialDomain||''])};
 }catch{return null}
}
function ack(dir,host,owner,turn){
 try{if(!owner||capture(host)?.identity!==owner.identity)return;
  for(const id of new Set([turn?.requestId,turn?.rootRequestId]))attribution.record(dir,owner.accountId,id);
 }catch{/* A usage observation must never interrupt the task. */}
}
module.exports={read,capture,ack};
