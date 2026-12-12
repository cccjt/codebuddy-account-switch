'use strict';
const fs=require('node:fs/promises'),path=require('node:path');
(async()=>{
 const html=await fs.readFile(path.join(__dirname,'../extension/ui.html'),'utf8');
 const stamp=Date.now();
 const fixture=html.replaceAll('{{nonce}}','fixture').replaceAll('{{csp}}',"'self'")
  .replace('{{css}}','../extension/ui.css?v='+stamp).replace('{{js}}','../extension/ui.js?v='+stamp)
  .replace('<div class="shell">','<script nonce="fixture" src="dashboard-browser.js?v='+stamp+'"></script><div class="shell">');
 await fs.writeFile(path.join(__dirname,'dashboard-browser.html'),fixture);
})();
