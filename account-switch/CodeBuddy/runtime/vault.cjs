'use strict';
const fs = require('node:fs/promises');
const path = require('node:path');
const {randomUUID} = require('node:crypto');
const {ensureAccountOrder}=require('./account-order.cjs');

async function atomicWrite(file, text) {
  await fs.mkdir(path.dirname(file), {recursive: true});
  const temp = `${file}.${randomUUID()}.tmp`;
  try {
    const handle = await fs.open(temp, 'wx', 0o600);
    try { await handle.writeFile(text, 'utf8'); await handle.sync(); } finally { await handle.close(); }
    await fs.rename(temp, file);
  } finally { await fs.rm(temp, {force: true}).catch(() => {}); }
}
function validateSession(session) {
  const uid = session?.account?.uid;
  if (typeof uid !== 'string' || !uid.trim() || uid.length > 256 || !session?.auth?.accessToken) throw Error('INVALID_SESSION');
  if (session.account.enterpriseId) throw Error('ENTERPRISE_ACCOUNT_UNSUPPORTED');
  return uid;
}
function publicCheckin(value){
 if(!value||!/^\d{4}-\d{2}-\d{2}$/.test(value.day)||!Number.isFinite(value.at)||!['checking','claimed','already','inactive','ineligible','ended','unknown','expired','failed'].includes(value.state))return undefined;
 return{day:value.day,at:value.at,state:value.state,...(Number.isFinite(value.credit)&&value.credit>=0?{credit:value.credit}:{}),balanceUpdated:value.balanceUpdated===true,
  ...(value.protocol==='workbuddy-v1'?{protocol:value.protocol}:{}),
  ...(['status','claim'].includes(value.phase)?{phase:value.phase}:{}),
  ...(['expired','rejected','rate_limited','unsupported','server','network','response'].includes(value.reason)?{reason:value.reason}:{}),
  ...(Number.isInteger(value.httpStatus)&&value.httpStatus>=100&&value.httpStatus<=599?{httpStatus:value.httpStatus}:{}),
  ...(Number.isSafeInteger(value.serverCode)?{serverCode:value.serverCode}:{}),
  ...(typeof value.deviceAttached==='boolean'?{deviceAttached:value.deviceAttached}:{})};
}
class Vault {
  constructor(dir, codec) { this.file = path.join(dir, 'accounts.enc'); this.codec = codec; this.tail = Promise.resolve(); }
  async read() {
    let raw;
    try { raw = await fs.readFile(this.file, 'utf8'); } catch (error) { if (error.code === 'ENOENT') return {version: 1, accounts: []}; throw error; }
    const value = JSON.parse(await this.codec.decrypt(raw));
    if (value.version !== 1 || !Array.isArray(value.accounts)) throw Error('VAULT_FORMAT_UNSUPPORTED');
    ensureAccountOrder(value.accounts);
    return value;
  }
  mutate(fn) {
    const work = this.tail.then(async () => { const data = await this.read(); const result = await fn(data); ensureAccountOrder(data.accounts); await atomicWrite(this.file, await this.codec.encrypt(JSON.stringify(data))); return result; });
    this.tail = work.catch(() => {}); return work;
  }
  async list() {
    await this.tail;
    return (await this.read()).accounts.map(({id, label, session, savedAt, addedAt, addedOrder, needsLogin, usage, checkin}) => ({id, label, name: session.account.nickname || session.account.enterpriseUserName || id, savedAt, addedAt, addedOrder, needsLogin: !!needsLogin, expiresAt: session.auth.expiresAt, usage, checkin:publicCheckin(checkin)}));
  }
  async get(id) { await this.tail; const entry = (await this.read()).accounts.find(a => a.id === id); if (!entry) throw Error('ACCOUNT_NOT_FOUND'); return entry.session; }
  upsert(session, label) {
    const id = validateSession(session);
    return this.mutate(data => { const previous = data.accounts.find(a => a.id === id); const next = {...previous, id, label: label ?? previous?.label ?? session.account.nickname ?? id, session, savedAt: Date.now(), addedAt: previous ? previous.addedAt : Date.now(), needsLogin: false}; if(previous?.session?.auth?.accessToken!==session.auth.accessToken&&previous?.checkin&&!['claimed','already'].includes(previous.checkin.state))delete next.checkin; if(previous)data.accounts[data.accounts.indexOf(previous)]=next;else data.accounts.push(next); return id; });
  }
  rename(id, label) { if (typeof label !== 'string' || !label.trim() || label.length > 80) throw Error('INVALID_LABEL'); return this.mutate(d => { const a = d.accounts.find(a => a.id === id); if (!a) throw Error('ACCOUNT_NOT_FOUND'); a.label = label.trim(); }); }
  mark(id, fields, expectedAccessToken) {
    return this.mutate(d => {
      const a=d.accounts.find(a=>a.id===id);
      if(!a||expectedAccessToken!==undefined&&a.session.auth.accessToken!==expectedAccessToken)return false;
      if('needsLogin' in fields)a.needsLogin=fields.needsLogin;
      if('usage' in fields)a.usage=fields.usage;
      if('checkin' in fields)a.checkin=publicCheckin(fields.checkin);
      return true;
    });
  }
  remove(id) { return this.mutate(d => { d.accounts = d.accounts.filter(a => a.id !== id); }); }
  async exportEncrypted() {await this.tail;return this.codec.encrypt(JSON.stringify(await this.read()));}
  async importEncrypted(ciphertext) {
    if(typeof ciphertext!=='string'||ciphertext.length>5*1024*1024)throw Error('INVALID_REQUEST');
    const data=JSON.parse(await this.codec.decrypt(ciphertext));
    if(data.version!==1||!Array.isArray(data.accounts)||data.accounts.length>100)throw Error('VAULT_FORMAT_UNSUPPORTED');
    const entries=data.accounts.map(a=>({id:validateSession(a.session),session:a.session,label:typeof a.label==='string'?a.label.slice(0,80):a.session.account.nickname||a.session.account.uid,savedAt:Date.now(),addedAt:Date.now()}));
    return this.mutate(d=>{for(const a of entries){if(!d.accounts.some(x=>x.id===a.id))d.accounts.push(a)}});
  }
}
module.exports = {Vault, atomicWrite, validateSession};
