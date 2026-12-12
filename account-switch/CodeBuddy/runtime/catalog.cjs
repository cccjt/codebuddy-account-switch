'use strict';
const fs=require('node:fs/promises');const path=require('node:path');const {randomUUID}=require('node:crypto');
const {atomicWrite}=require('./vault.cjs');
class Catalog {
  constructor(service, projects, dataDir) { this.service=service;this.projects=projects;this.dataDir=dataDir; }
  async localSessions() {
    const ids=new Set();
    let buckets;try{buckets=await fs.readdir(this.projects,{withFileTypes:true})}catch(e){if(e.code==='ENOENT')return ids;throw e}
    for(const bucket of buckets.filter(b=>b.isDirectory())) for(const file of await fs.readdir(path.join(this.projects,bucket.name),{withFileTypes:true})) if(file.isFile()&&file.name.endsWith('.jsonl'))ids.add(file.name.slice(0,-6));
    return ids;
  }
  async prepare(enrolled, from, to) {
    if(!enrolled.includes(from)||!enrolled.includes(to))throw Error('ACCOUNT_NOT_ENROLLED');
    const cat=await this.service.catalog();
    const placeholders=enrolled.map(()=>'?').join(',');
    const rows=await cat.db.all(`SELECT id,user_id,workspace,workspace_authority,runtime_provider,runtime_session_id,deleted_at FROM conversations WHERE user_id IN (${placeholders})`,enrolled);
    const local=await this.localSessions();
    const shared=[],skipped=[];
    for(const row of rows) {
      const reason=row.workspace_authority?'REMOTE_HISTORY_UNSUPPORTED':row.runtime_provider&&row.runtime_provider!=='cbc'?'HISTORY_PROVIDER_UNSUPPORTED':!local.has(row.runtime_session_id||row.id)?'LOCAL_HISTORY_MISSING':null;
      if(reason)skipped.push({id:row.id,owner:row.user_id,reason});
      else shared.push({id:row.id,owner:row.user_id});
    }
    const journal={version:1,id:randomUUID(),from,to,phase:'prepared',createdAt:Date.now(),rows:shared,skipped};
    await this.write(journal);return journal;
  }
  async write(j) {await atomicWrite(path.join(this.dataDir,'switch-journal.json'),JSON.stringify(j));}
  async move(j,restore) {
    await this.service.enqueueV2Write(async()=>{
      const cat=await this.service.catalog();
      await cat.db.transaction(async db=>{
        for(const row of j.rows){
          const current=await db.get('SELECT user_id FROM conversations WHERE id = ?',[row.id]);
          if(!current)throw Error('HISTORY_CHANGED_DURING_SWITCH');
          const expected=restore?j.to:row.owner,target=restore?row.owner:j.to;
          if(current.user_id===target)continue;
          if(current.user_id!==expected)throw Error('HISTORY_OWNER_CONFLICT');
          await db.run('UPDATE conversations SET user_id = ?, revision = revision + 1 WHERE id = ? AND user_id = ?',[target,row.id,expected]);
          await db.run('UPDATE conversation_runtime_sources SET user_id = ? WHERE conversation_id = ? AND user_id = ?',[target,row.id,expected]);
          await db.run('UPDATE catalog_applied_events SET user_id = ? WHERE conversation_id = ? AND user_id = ?',[target,row.id,expected]);
        }
        await db.run('UPDATE catalog_metadata SET head_revision = head_revision + 1 WHERE singleton = 1');
      });
    });
  }
  async apply(j){await this.move(j,false);j.phase='history-moved';await this.write(j);}
  async restore(j){await this.move(j,true);j.phase='rolled-back';await this.write(j);}
  async verify(j){const cat=await this.service.catalog();for(const row of j.rows){const found=await cat.db.get('SELECT user_id FROM conversations WHERE id = ?',[row.id]);if(found?.user_id!==j.to)throw Error('HISTORY_VERIFY_FAILED')}}
  async finish(j,success){j.phase=success?'committed':'rolled-back';await this.write(j);await atomicWrite(path.join(this.dataDir,'journals',`${j.createdAt}-${j.id}.json`),JSON.stringify(j));await fs.rm(path.join(this.dataDir,'switch-journal.json'),{force:true});}
}
module.exports={Catalog};
