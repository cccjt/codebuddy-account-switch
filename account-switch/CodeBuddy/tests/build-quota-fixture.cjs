'use strict';
const fs=require('node:fs/promises'),path=require('node:path');
(async()=>{const profile=await require('../tools/profile.cjs').profile(path.resolve(__dirname,'..')),edits=profile.files.find(f=>f.path.endsWith('main.aacd8a2c.js')).edits;await fs.writeFile(path.join(__dirname,'quota-injected.js'),'function buildItems(C,n,az,aG,aQ,rU=null,rz=null,l=null,ak="idle",r0="a"){'+edits[1].replace+'let '+edits[0].replace+';return aK;}return tG();}');})();
