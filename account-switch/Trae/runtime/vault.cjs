'use strict';
const {ensureAccountOrder}=require('./account-order.cjs');
const fs=require('node:fs/promises'),path=require('node:path'),{randomUUID}=require('node:crypto');
async function atomicWrite(file,text){await fs.mkdir(path.dirname(file),{recursive:true});const tmp=file+'.'+randomUUID()+'.tmp';try{const f=await fs.open(tmp,'wx',0o600);try{await f.writeFile(text);await f.sync()}finally{await f.close()}await fs.rename(tmp,file)}finally{await fs.rm(tmp,{force:true}).catch(()=>{})}}
function validateSession(s){if(typeof s?.userId!=='string'||!s.userId||s.userId.length>256||typeof s.token!=='string'||!s.token)throw Error('INVALID_SESSION');if(s.account?.scope!=='marscode'||s.account?.tenant_id||s.account?.enterprise_id)throw Error('ACCOUNT_TYPE_UNSUPPORTED');return s.userId}
function displayPhone(account){const value=account?.nonPlainTextMobile;return typeof value==='string'&&/^[+\d*\s()-]{5,32}$/.test(value)&&value.replace(/\D/g,'').length>=4?value.trim():null}
class Vault{
 constructor(dir,codec){this.file=path.join(dir,'accounts.enc');this.codec=codec;this.tail=Promise.resolve()}
 async read(){let text;try{text=await fs.readFile(this.file,'utf8')}catch(e){if(e.code==='ENOENT')return{version:1,accounts:[]};throw e}const d=JSON.parse(await this.codec.decrypt(text));if(d.version!==1||!Array.isArray(d.accounts))throw Error('VAULT_INVALID');ensureAccountOrder(d.accounts);return d}
 mutate(fn){const p=this.tail.then(async()=>{const d=await this.read(),r=await fn(d);ensureAccountOrder(d.accounts);await atomicWrite(this.file,await this.codec.encrypt(JSON.stringify(d)));return r});this.tail=p.catch(()=>{});return p}
 async list(){await this.tail;return(await this.read()).accounts.map(a=>({id:a.id,label:a.label,name:a.session.account.username||a.id,phone:displayPhone(a.session.account),savedAt:a.savedAt,addedAt:a.addedAt,addedOrder:a.addedOrder,expiresAt:a.session.expiredAt,needsLogin:!!a.needsLogin,usage:a.usage,checkin:a.checkin}))}
 async get(id){await this.tail;const a=(await this.read()).accounts.find(a=>a.id===id);if(!a)throw Error('ACCOUNT_NOT_FOUND');return a.session}
 upsert(session,label){const id=validateSession(session);return this.mutate(d=>{const old=d.accounts.find(a=>a.id===id),a={...old,id,label:label??old?.label??session.account.username??id,session:structuredClone(session),savedAt:Date.now(),addedAt:old?old.addedAt:Date.now(),needsLogin:false};if(old)d.accounts[d.accounts.indexOf(old)]=a;else d.accounts.push(a);return id})}
 mark(id,fields,token){return this.mutate(d=>{const a=d.accounts.find(a=>a.id===id);if(!a||token!==undefined&&a.session.token!==token)return false;for(const k of ['usage','checkin','needsLogin'])if(k in fields)a[k]=fields[k];return true})}
 rename(id,label){if(typeof label!=='string'||!label.trim()||label.length>80)throw Error('INVALID_LABEL');return this.mutate(d=>{const a=d.accounts.find(a=>a.id===id);if(!a)throw Error('ACCOUNT_NOT_FOUND');a.label=label.trim()})}
 remove(id){return this.mutate(d=>{d.accounts=d.accounts.filter(a=>a.id!==id)})}
}
module.exports={Vault,validateSession,atomicWrite};
