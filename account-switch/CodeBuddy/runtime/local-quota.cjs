'use strict';
const fs=require('node:fs/promises'),path=require('node:path'),os=require('node:os'),{createHash,randomUUID}=require('node:crypto');
const {readUsage}=require('./insights.cjs'),{atomicWrite}=require('./vault.cjs');
const finite=v=>typeof v==='number'&&Number.isFinite(v)&&v>=0;
const numeric=v=>(typeof v==='number'||typeof v==='string'&&/^\d+(\.\d+)?$/.test(v.trim()))&&finite(Number(v));
function sampleOf(item,at){
 if(typeof item?.model!=='string'||!item.model||item.model.length>256||!numeric(item.percent)||!numeric(item.resetAt??item.reset_at)||!finite(at)||!at)return null;
 const shared=item.sharedModels??item.shared_models;
 return{model:item.model,percent:Math.min(100,Number(item.percent)),resetAt:Number(item.resetAt??item.reset_at),at,sharedModels:Array.isArray(shared)?[...new Set(shared.filter(s=>typeof s==='string'&&s&&s.length<=256))].sort():[]};
}
function ownedUsage(records,evidence,accountId){
 const owners=new Map(),unique=new Map(),own=[],unknown=[];
 for(const e of evidence){if(!owners.has(e.turn))owners.set(e.turn,new Set());owners.get(e.turn).add(e.accountId)}
 for(const r of records){const prev=unique.get(r.key);if(!prev||(r.at||0)>=(prev.at||0))unique.set(r.key,r)}
 for(const r of unique.values()){const ids=owners.get(r.turn);if(ids?.size===1){if(ids.has(accountId))own.push(r)}else unknown.push(r)}
 return{records:own,unknown};
}
function compactSamples(samples,now){
 const byModel=new Map();
 for(const raw of samples){const s=sampleOf(raw,raw?.at);if(!s||s.at>now||s.at<now-7*86400000)continue;if(!byModel.has(s.model))byModel.set(s.model,[]);byModel.get(s.model).push(s)}
 const out=[];for(const list of byModel.values()){
  list.sort((a,b)=>a.at-b.at);const keep=[];
  const same=(a,b)=>a&&b&&a.percent===b.percent&&a.resetAt===b.resetAt&&JSON.stringify(a.sharedModels)===JSON.stringify(b.sharedModels);
  for(const s of list){const prev=keep.at(-1);if(same(prev,s)){if(prev.at===s.at)continue;if(same(keep.at(-2),s)){keep[keep.length-1]=s;continue}}keep.push(s)}
  out.push(...keep.slice(-64));
 }return out;
}
function projectQuota(records,samples,models,now=Date.now(),complete=true,unknown=[]){
 const start=new Date(now);start.setHours(0,0,0,0);const points=compactSamples(samples,now);
 const totalBetween=(ids,from,to)=>records.filter(r=>ids.has(r.modelId)&&r.at>from&&r.at<=to).reduce((sum,r)=>sum+r.total,0);
 return [...new Set(models)].map(id=>{
  const today=records.filter(r=>r.modelId===id&&r.at>=start.getTime()&&r.at<=now),total=today.reduce((s,r)=>s+r.total,0);
  const credits=today.filter(r=>finite(r.credit));
  const row={id,total,calls:today.length,credit:credits.length?credits.reduce((s,r)=>s+r.credit,0):null,creditIncomplete:credits.length<today.length,since:start.getTime(),remaining:null,status:complete?'learning':'incomplete',intervals:0,calibratedAt:null,resetAt:null};
  const candidates=points.filter(s=>s.model===id||s.sharedModels.includes(id)),active=candidates.filter(s=>s.resetAt*1000>now),linked=active.length?active:candidates;
  linked.sort((a,b)=>a.at-b.at||Number(a.model===id)-Number(b.model===id));const last=linked.at(-1);if(!last)return row;
  row.calibratedAt=last.at;row.resetAt=last.resetAt>0?last.resetAt*1000:null;
  if(!complete||!row.resetAt||row.resetAt<=now){if(complete)row.status='expired';return row}
  let cycle=[];const members=s=>[...new Set([s.model,...s.sharedModels])].sort(),pool=JSON.stringify(members(last)),ids=new Set(members(last));
  const timeline=points.filter(s=>s.at<=last.at&&members(s).some(m=>ids.has(m))).sort((a,b)=>a.at-b.at);
  for(const s of timeline){if(s.resetAt!==last.resetAt||JSON.stringify(members(s))!==pool){cycle=[];continue}if(cycle.length&&s.percent<cycle.at(-1).percent)cycle=[];if(cycle.at(-1)?.at===s.at&&cycle.at(-1)?.percent===s.percent)continue;cycle.push(s)}
  const rates=[];
  const ambiguous=(from,to)=>unknown.some(r=>ids.has(r.modelId)&&r.at>from&&r.at<=to);
  let anchor=cycle[0];for(let i=1;i<cycle.length;i++){const b=cycle[i];if(b.percent===anchor.percent)continue;const tokens=totalBetween(ids,anchor.at,b.at),diff=b.percent-anchor.percent;if(tokens>0&&diff>0&&b.percent<100&&!ambiguous(anchor.at,b.at))rates.push(diff/tokens);anchor=b}
  const recent=rates.slice(-5).sort((a,b)=>a-b);row.intervals=recent.length;if(!recent.length)return row;
  if(ambiguous(last.at,now)){row.status='incomplete';return row}
  const rate=recent[Math.floor(recent.length/2)],delta=totalBetween(ids,last.at,now);
  row.remaining=Math.max(0,Math.min(100,100-last.percent-delta*rate));row.status='estimated';return row;
 });
}
class LocalQuota{
 constructor(dataDir,projectsRoot){this.dataDir=dataDir;this.projectsRoot=projectsRoot;this.cache=new Map();this.run=randomUUID();this.tail=Promise.resolve()}
 async cached(file,read){const stat=await fs.stat(file),key=`${stat.mtimeMs}/${stat.size}`;let entry=this.cache.get(file);if(!entry||entry.key!==key){entry={key,value:await read(file)};this.cache.set(file,entry)}return entry.value}
 async collect(){
  const records=[],evidence=[],seen=new Set();let errors=0;
  const entries=async dir=>{try{return await fs.readdir(dir,{withFileTypes:true})}catch(e){if(e.code!=='ENOENT')errors++;return[]}};
  for(const bucket of await entries(this.projectsRoot)){if(!bucket.isDirectory())continue;const dir=path.join(this.projectsRoot,bucket.name);
   for(const item of await entries(dir)){if(!item.isFile()||!item.name.endsWith('.jsonl'))continue;const file=path.join(dir,item.name);seen.add(file);try{const r=await this.cached(file,readUsage);records.push(...r.records);errors+=r.malformed+r.unsupported+r.untimed}catch{errors++}}
  }
  const dir=path.join(this.dataDir,'insights');for(const item of await entries(dir)){if(!item.isFile()||!/^calls-[\w-]+\.jsonl$/.test(item.name))continue;const file=path.join(dir,item.name);seen.add(file);try{
   const result=await this.cached(file,async f=>{const rows=[],lines=(await fs.readFile(f,'utf8')).split('\n');let invalid=0;for(const line of lines){if(!line.trim())continue;try{const e=JSON.parse(line);if(!/^[a-f0-9]{64}$/.test(e.turn)||typeof e.accountId!=='string')throw Error();rows.push({turn:e.turn,accountId:e.accountId})}catch{invalid++}}return{rows,invalid}});evidence.push(...result.rows);errors+=result.invalid;
  }catch{errors++}}
  for(const file of this.cache.keys())if(!seen.has(file))this.cache.delete(file);
  return{records,evidence,errors};
 }
 read(port){const work=this.tail.then(()=>this.perform(port));this.tail=work.catch(()=>{});return work}
 observe(port){const work=this.tail.then(async()=>{
  const {identity,accountId,getIdentity,result,now=Date.now()}=port;if(!identity||!accountId||await getIdentity()!==identity||!Array.isArray(result?.items))return;
  const scope=createHash('sha256').update(JSON.stringify([identity,this.projectsRoot])).digest('hex'),dir=path.join(this.dataDir,'quota-calibration',scope),file=path.join(dir,this.run+'.json');
  let stored=[];try{const data=JSON.parse(await fs.readFile(file,'utf8'));if(data.version===1&&Array.isArray(data.samples))stored=data.samples}catch(e){if(e.code!=='ENOENT')return}
  const at=now-(finite(result.ageMs)?result.ageMs:0),samples=compactSamples([...stored,...result.items.map(item=>sampleOf(item,at)).filter(Boolean)],now);
  if(await getIdentity()!==identity||JSON.stringify(samples)===JSON.stringify(stored))return;await atomicWrite(file,JSON.stringify({version:1,samples}));
 });this.tail=work.catch(()=>{});return work}
 async perform({identity,accountId,getIdentity,models,fetchOfficial,now=Date.now()}){
  if(!identity||!accountId||await getIdentity()!==identity)throw Error('QUOTA_ACCOUNT_CHANGED');
  const [officialResult,localResult]=await Promise.allSettled([fetchOfficial(),this.collect()]);
  if(await getIdentity()!==identity)throw Error('QUOTA_ACCOUNT_CHANGED');
  const official=officialResult.status==='fulfilled'&&Array.isArray(officialResult.value?.items)?officialResult.value:null;
  const base=official?{...official,ageMs:finite(official.ageMs)?official.ageMs:0}:{requested:models,items:[],ageMs:0};
  if(localResult.status!=='fulfilled')return{...base,local:[],localUnavailable:true,officialUnavailable:!official};
  const scan=localResult.value,owned=ownedUsage(scan.records,scan.evidence,accountId),scope=createHash('sha256').update(JSON.stringify([identity,this.projectsRoot])).digest('hex'),dir=path.join(this.dataDir,'quota-calibration',scope),file=path.join(dir,this.run+'.json');
  let samples=[],errors=scan.errors;try{for(const entry of await fs.readdir(dir,{withFileTypes:true})){if(!entry.isFile()||!entry.name.endsWith('.json'))continue;try{const stored=JSON.parse(await fs.readFile(path.join(dir,entry.name),'utf8'));if(stored.version!==1||!Array.isArray(stored.samples))throw Error();samples.push(...stored.samples)}catch{errors++}}}catch(e){if(e.code!=='ENOENT')errors++}
  const prior=compactSamples(samples,now),incoming=[];
  if(!errors){for(const r of owned.records){if(r.quota&&r.at){const s=sampleOf(r.quota,r.at);if(s)incoming.push(s)}}for(const item of base.items){const s=sampleOf(item,now-base.ageMs);if(s)incoming.push(s)}}
  samples=compactSamples([...prior,...incoming],now);
  if(await getIdentity()!==identity)throw Error('QUOTA_ACCOUNT_CHANGED');
  if(JSON.stringify(samples)!==JSON.stringify(prior)){try{await atomicWrite(file,JSON.stringify({version:1,samples}))}catch{errors++}}
  const local=projectQuota(owned.records,samples,models,now,errors===0,owned.unknown);
  for(const row of local){const unknown=owned.unknown.filter(r=>r.modelId===row.id&&r.at>=row.since&&r.at<=now),credits=unknown.filter(r=>finite(r.credit));row.unattributedCalls=unknown.length;row.unattributedTotal=unknown.reduce((sum,r)=>sum+r.total,0);row.unattributedCredit=credits.length?credits.reduce((sum,r)=>sum+r.credit,0):null;}
  if(await getIdentity()!==identity)throw Error('QUOTA_ACCOUNT_CHANGED');
  return{...base,local,localUnavailable:false,localIncomplete:errors>0,officialUnavailable:!official};
 }
}
const instances=new Map();
function instance(options){const projectsRoot=path.join(process.env.CODEBUDDY_CONFIG_DIR||path.join(os.homedir(),'.codebuddy'),'projects'),key=JSON.stringify([options.dataDir,projectsRoot]);if(!instances.has(key))instances.set(key,new LocalQuota(options.dataDir,projectsRoot));return instances.get(key)}
function read(options){return instance(options).read(options)}
function observe(options){return instance(options).observe(options)}
module.exports={LocalQuota,read,observe,projectQuota,ownedUsage,sampleOf,compactSamples};
