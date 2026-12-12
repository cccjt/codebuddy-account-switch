'use strict';
const path=require('node:path'),{profile}=require('./profile.cjs'),patch=require('./patch.cjs');
async function run(){const root=path.resolve(__dirname,'..'),action=process.argv[2]||'check',app=path.resolve(process.argv[3]||'D:/soft/ide/Trae CN/resources/app');if(action==='uninstall'){await patch.uninstall(app,root);console.log('原生接入已还原；加密账号库未删除。');return}const changes=await patch.plan(app,root,await profile(root));if(action==='apply'){await patch.apply(changes,root);console.log(`适配完成，写入 ${changes.length} 个文件；当前 Trae 未重启。`)}else if(action==='check')console.log(`Trae CN 3.4.30 构建匹配，${changes.length} 个文件待安装。`);else throw Error('UNKNOWN_ACTION')}
run().catch(e=>{console.error(e.message);process.exitCode=1});
