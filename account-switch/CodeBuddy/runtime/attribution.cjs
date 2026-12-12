'use strict';
const fs=require('node:fs'),path=require('node:path'),{createHash,randomUUID}=require('node:crypto');
const seen=new Set(),run=randomUUID();
// Called only for a live request owned by the native worker, never history replay.
function record(dir,accountId,requestId){
 if(typeof accountId!=='string'||!accountId||typeof requestId!=='string'||!requestId)return;
 const turn=createHash('sha256').update(requestId).digest('hex'),key=accountId+':'+turn;if(seen.has(key))return;
 try{fs.mkdirSync(dir,{recursive:true});fs.appendFileSync(path.join(dir,`calls-${run}.jsonl`),JSON.stringify({turn,accountId})+'\n',{encoding:'utf8',mode:0o600});seen.add(key)}catch{/* Missing evidence remains unknown; never interrupt the user's task. */}
}
module.exports={record};
