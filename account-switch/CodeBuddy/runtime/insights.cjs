'use strict';
const fs=require('node:fs/promises'),{createReadStream}=require('node:fs'),path=require('node:path');
const readline=require('node:readline'),{randomUUID,createHash}=require('node:crypto');
const {atomicWrite}=require('./vault.cjs');
const number=v=>(typeof v==='number'||typeof v==='string'&&v.trim()!=='')&&Number.isFinite(Number(v))&&Number(v)>=0?Number(v):null;
const first=(...xs)=>xs.map(number).find(x=>x!==null)??0;
function timestamp(v){const n=typeof v==='number'?v:Date.parse(v);return Number.isFinite(n)&&n>0?(n<1e11?n*1000:n):null;}
function balanceSnapshot(accountId,usage,at=Date.now()){
 if(!usage||typeof usage!=='object')return null;
 return{accountId,at,left:number(usage.usageLeft),total:number(usage.usageTotal)};
}
async function readUsage(file){
 const steps=new Map();let malformed=0,unsupported=0,untimed=0;
 const stream=createReadStream(file,{encoding:'utf8'}),lines=readline.createInterface({input:stream,crlfDelay:Infinity});
 try{for await(const line of lines){
  if(!line.trim())continue;let row;try{row=JSON.parse(line)}catch{malformed++;continue}
  const p=row.providerData,u=p?.rawUsage;
  if(!u||typeof u!=='object'){if(row.message?.usage||p?.usage)unsupported++;continue}
  if(typeof p.conversationRequestId!=='string'||typeof p.messageId!=='string'){unsupported++;continue}
  const at=timestamp(row.timestamp);if(!at)untimed++;
  const input=first(u.prompt_tokens,u.inputTokens,u.input_tokens),output=first(u.completion_tokens,u.outputTokens,u.output_tokens);
  // Hash opaque request identifiers; never send trace/request IDs or message bodies to the UI.
  const key=createHash('sha256').update(JSON.stringify([p.conversationRequestId,p.messageId])).digest('hex');
  const turn=createHash('sha256').update(p.conversationRequestId).digest('hex');
  const q=u.quota,quota=typeof q?.model==='string'&&number(q.percent)!==null&&number(q.resetAt??q.reset_at)!==null?{model:q.model,percent:number(q.percent),resetAt:number(q.resetAt??q.reset_at),sharedModels:Array.isArray(q.sharedModels??q.shared_models)?(q.sharedModels??q.shared_models).filter(s=>typeof s==='string'):[]}:null;
  steps.set(key,{key,turn,at,input,output,total:input+output,cached:first(u.prompt_cache_hit_tokens,u.cachedInputTokens,u.cache_read_input_tokens,u.prompt_tokens_details?.cached_tokens),cacheWrite:first(u.prompt_cache_write_tokens,u.cache_creation_input_tokens),credit:number(u.credit),model:String(p.requestModelName||p.model||p.requestModelId||'未知模型').slice(0,120),modelId:String(p.requestModelId||p.model||p.requestModelName||'').slice(0,256),quota});
 }}finally{lines.close();stream.destroy()}
 return{records:[...steps.values()],malformed,unsupported,untimed};
}
const empty=()=>({input:0,output:0,total:0,cached:0,cacheWrite:0,credit:0,creditCalls:0,calls:0});
function add(to,r){for(const k of ['input','output','total','cached','cacheWrite'])to[k]+=r[k]||0;if(r.credit!==null&&r.credit!==undefined){to.credit+=r.credit;to.creditCalls++}to.calls++;}
function group(map,id,r){if(!map.has(id))map.set(id,{id,...empty()});add(map.get(id),r)}
function day(at){const d=new Date(at);return`${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,'0')}-${String(d.getDate()).padStart(2,'0')}`}
function aggregate(tasks,evidence,enrolled,{days=30,account='all',now=Date.now()}={}){
 const start=new Date(now);start.setHours(0,0,0,0);if(days)start.setDate(start.getDate()-days+1);
 const cutoff=days?start.getTime():0,unique=new Map(),byTask=[],accountMap=new Map(),modelMap=new Map(),daily=new Map(),totals=empty();
 const owners=new Map();for(const e of evidence){if(typeof e.turn!=='string'||typeof e.accountId!=='string')continue;if(!owners.has(e.turn))owners.set(e.turn,new Set());owners.get(e.turn).add(e.accountId)}
 const accepted=r=>{const ids=owners.get(r.turn),owner=ids?.size===1?[...ids][0]:'unknown';return{...r,accountId:enrolled.includes(owner)?owner:'unknown'}};
 for(const task of tasks){const total=empty();for(const original of task.records){const r=accepted(original);if((days&&(!r.at||r.at<cutoff))||r.at>now||(account!=='all'&&account!==r.accountId))continue;add(total,r);const prior=unique.get(r.key);if(!prior||(r.at||0)>=(prior.at||0))unique.set(r.key,r)}byTask.push({id:task.id,...total})}
 for(const r of unique.values()){add(totals,r);group(accountMap,r.accountId,r);group(modelMap,r.model,r);group(daily,r.at?day(r.at):'日期未知',r)}
 return{totals,accounts:[...accountMap.values()].sort((a,b)=>b.total-a.total),models:[...modelMap.values()].sort((a,b)=>b.total-a.total),days:[...daily.values()].sort((a,b)=>a.id.localeCompare(b.id)),tasks:byTask.sort((a,b)=>b.total-a.total)};
}
class Insights{
 constructor(service,projects,dataDir){this.service=service;this.projects=projects;this.dir=path.join(dataDir,'insights');this.file=path.join(this.dir,`${Date.now()}-${randomUUID()}.json`);this.ledger={version:1,balances:[]};this.cache=new Map();this.tail=Promise.resolve();}
 mutate(fn){const work=this.tail.then(async()=>{fn();await atomicWrite(this.file,JSON.stringify(this.ledger))});this.tail=work.catch(()=>{});return work;}
 balance(id,usage){const snap=balanceSnapshot(id,usage);if(!snap)return Promise.resolve();return this.mutate(()=>this.ledger.balances.push(snap));}
 async ledgers(enrolled){await this.tail;const result={evidence:[],balances:[],errors:0};let files;try{files=await fs.readdir(this.dir,{withFileTypes:true})}catch(e){if(e.code==='ENOENT')return result;throw e}
  for(const f of files.filter(f=>f.isFile()&&f.name.endsWith('.json'))){try{const d=JSON.parse(await fs.readFile(path.join(this.dir,f.name),'utf8'));if(d.version!==1)throw Error();result.balances.push(...d.balances.filter(s=>enrolled.includes(s.accountId)).map(s=>({accountId:s.accountId,at:s.at,left:number(s.left),total:number(s.total)})))}catch{result.errors++}}
  for(const f of files.filter(f=>f.isFile()&&/^calls-[\w-]+\.jsonl$/.test(f.name))){const stream=createReadStream(path.join(this.dir,f.name),{encoding:'utf8'}),lines=readline.createInterface({input:stream,crlfDelay:Infinity});try{for await(const line of lines){try{const e=JSON.parse(line);if(/^[a-f0-9]{64}$/.test(e.turn)&&typeof e.accountId==='string')result.evidence.push({turn:e.turn,accountId:e.accountId});else result.errors++}catch{result.errors++}}}catch{result.errors++}finally{lines.close();stream.destroy()}}
  return result;
 }
 async files(){const result=new Map();let errors=0,buckets;try{buckets=await fs.readdir(this.projects,{withFileTypes:true})}catch(e){if(e.code==='ENOENT')return{result,errors};throw e}
  for(const b of buckets.filter(b=>b.isDirectory())){try{for(const f of await fs.readdir(path.join(this.projects,b.name),{withFileTypes:true})){if(!f.isFile()||!f.name.endsWith('.jsonl'))continue;const id=f.name.slice(0,-6);if(result.has(id))result.set(id,null);else result.set(id,path.join(this.projects,b.name,f.name))}}catch{errors++}}
  return{result,errors};
 }
 async conversations(enrolled){
  if(!enrolled.length)return{tasks:[],scanErrors:0,truncated:false};const {db}=await this.service.catalog();
  const rows=await db.all(`SELECT id,user_id,title,custom_title,workspace,workspace_display_name,workspace_authority,runtime_provider,runtime_session_id,last_message_at,created_at,archived_at FROM conversations WHERE deleted_at IS NULL AND user_id IN (${enrolled.map(()=>'?').join(',')}) ORDER BY last_message_at DESC LIMIT 5001`,enrolled);
  const files=await this.files();return{scanErrors:files.errors,truncated:rows.length>5000,tasks:rows.slice(0,5000).map(r=>{const file=files.result.get(r.runtime_session_id||r.id);return{id:r.id,owner:r.user_id,title:String(r.custom_title||r.title||'未命名任务').slice(0,300),workspace:String(r.workspace_display_name||r.workspace||'本地工作区').slice(0,300),updatedAt:timestamp(r.last_message_at||r.created_at),archived:!!r.archived_at,availability:r.workspace_authority?'remote':r.runtime_provider&&r.runtime_provider!=='cbc'?'unsupported':file?'ready':'missing',file}})};
 }
 async report(enrolled,options={}){
  const data=await this.conversations(enrolled),ledger=await this.ledgers(enrolled),coverage={missing:0,unreadable:0,malformed:0,unsupported:0,untimed:0,scanErrors:data.scanErrors+ledger.errors,truncated:data.truncated},tasks=[];
  for(const task of data.tasks){let records=[];if(task.availability!=='ready'){coverage.missing++}else{try{const stat=await fs.stat(task.file),key=`${stat.mtimeMs}/${stat.size}`;let cached=this.cache.get(task.file);if(!cached||cached.key!==key){cached={key,...await readUsage(task.file)};this.cache.set(task.file,cached)}records=cached.records;for(const k of ['malformed','unsupported','untimed'])coverage[k]+=cached[k]}catch{coverage.unreadable++}}tasks.push({...task,records});}
  const live=new Set(data.tasks.map(t=>t.file));for(const f of this.cache.keys())if(!live.has(f))this.cache.delete(f);
  return{updatedAt:Date.now(),coverage,conversations:data.tasks.map(({file,...safe})=>safe),statistics:aggregate(tasks,ledger.evidence,enrolled,options),balances:ledger.balances.sort((a,b)=>b.at-a.at).slice(0,1000)};
 }
 async resolve(id,enrolled){const {tasks}=await this.conversations(enrolled);const t=tasks.find(t=>t.id===id);if(!t)throw Error('ACCOUNT_NOT_ENROLLED');if(t.availability==='remote')throw Error('REMOTE_HISTORY_UNSUPPORTED');if(t.availability==='unsupported')throw Error('HISTORY_PROVIDER_UNSUPPORTED');if(t.availability!=='ready')throw Error('LOCAL_HISTORY_MISSING');return{id:t.id,owner:t.owner};}
}
// Best-effort local credit consumed today by one account. No official API call.
async function todayCredit(dataDir,projectsRoot,accountId,now=Date.now()){
 if(!accountId)return 0;
 const evidence=[];
 try{for(const entry of await fs.readdir(path.join(dataDir,'insights'),{withFileTypes:true})){
  if(!entry.isFile()||!/^calls-[\w-]+\.jsonl$/.test(entry.name))continue;
  const stream=createReadStream(path.join(dataDir,'insights',entry.name),{encoding:'utf8'}),lines=readline.createInterface({input:stream,crlfDelay:Infinity});
  try{for await(const line of lines){try{const e=JSON.parse(line);if(/^[a-f0-9]{64}$/.test(e.turn)&&typeof e.accountId==='string')evidence.push({turn:e.turn,accountId:e.accountId})}catch{}}}finally{lines.close();stream.destroy()}
 }}catch(e){if(e.code!=='ENOENT')return 0}
 const tasks=[];let buckets=[];
 try{buckets=await fs.readdir(projectsRoot,{withFileTypes:true})}catch(e){if(e.code!=='ENOENT')return 0}
 for(const bucket of buckets){if(!bucket.isDirectory())continue;const dir=path.join(projectsRoot,bucket.name);let files=[];
  try{files=await fs.readdir(dir,{withFileTypes:true})}catch{continue}
  for(const item of files){if(!item.isFile()||!item.name.endsWith('.jsonl'))continue;
   try{const {records}=await readUsage(path.join(dir,item.name));tasks.push({id:item.name.slice(0,-6),records})}catch{}
  }
 }
 const stats=aggregate(tasks,evidence,[accountId],{days:1,account:accountId,now});
 const row=stats.accounts.find(a=>a.id===accountId);
 return row?.credit||0;
}
module.exports={Insights,readUsage,aggregate,balanceSnapshot,todayCredit};
