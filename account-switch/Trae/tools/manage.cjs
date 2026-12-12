'use strict';
const path=require('node:path'),{profile,DEFAULT_APP}=require('./profile.cjs'),patch=require('./patch.cjs'),{maintain}=require('./maintenance.cjs');
async function run(){
 const root=path.resolve(__dirname,'..'),action=process.argv[2]||'check',app=path.resolve(process.argv[3]||DEFAULT_APP);
 if(action==='check'){const p=await profile(root,app),changes=await patch.plan(app,root,p);console.log(`Trae CN ${p.version}（${p.build}）接口检测通过，${changes.length} 个文件待安装。`);return}
 if(action!=='apply'&&action!=='uninstall')throw Error('UNKNOWN_ACTION');
 const result=await maintain(root,app,{restore:action==='uninstall'});
 console.log(result.status==='restored'?'原生接入已还原，自动修复已暂停；加密账号库未删除。':`接口适配完成，写入 ${result.changed} 个文件；当前 Trae 未重启。`);
}
run().catch(e=>{console.error(e.message);process.exitCode=1});
