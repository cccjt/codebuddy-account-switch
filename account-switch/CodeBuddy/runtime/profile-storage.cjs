'use strict';
const path=require('node:path'),os=require('node:os'),{createHash}=require('node:crypto');
// Electron safeStorage keys belong to a user-data directory, not just a Windows user.
function accountDirectory(dataDir,userDataPath,regularPath=path.join(process.env.APPDATA||path.join(os.homedir(),'AppData','Roaming'),'CodeBuddy CN')){
 if(typeof userDataPath!=='string'||!path.isAbsolute(userDataPath))throw Error('PROFILE_UNAVAILABLE');
 const canonical=p=>{const value=path.resolve(p);return process.platform==='win32'?value.toLowerCase():value};
 const profile=canonical(userDataPath);
 if(profile===canonical(regularPath))return path.resolve(dataDir);
 return path.join(path.resolve(dataDir),'account-profiles',createHash('sha256').update(profile).digest('hex').slice(0,24));
}
module.exports={accountDirectory};
