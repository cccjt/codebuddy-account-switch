'use strict';
const path=require('node:path');const fs=require('node:fs/promises');const{profile}=require('./profile.cjs');const patch=require('./patch.cjs');
async function run(){const root=path.resolve(__dirname,'..'),action=process.argv[2]||'check',app=path.resolve(process.argv[3]||'D:/soft/ide/CodeBuddy CN/resources/app');if(action==='uninstall'){await patch.uninstall(app,root);console.log('原生接入已还原。账号、任务和备份未删除。');return}const changes=await patch.plan(app,root,await profile(root));if(action==='apply'){await patch.apply(changes,root);console.log(`原生接入已检查，写入 ${changes.length} 个文件。当前运行中的应用未重启。`)}else if(action==='check')console.log(`版本匹配；${changes.length} 个文件需要安装接入。`);else throw Error('Unknown action')}
run().catch(e=>{console.error(e.message);process.exitCode=1});
