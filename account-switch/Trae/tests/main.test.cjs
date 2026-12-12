'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs/promises'),path=require('node:path'),os=require('node:os'),Module=require('node:module');
async function harness(t){
 const dir=await fs.mkdtemp(path.join(os.tmpdir(),'trma-main-'));t.after(()=>fs.rm(dir,{recursive:true,force:true}));
 // Evaluate a fresh main module with a fake OS cipher; no real auth profiles are read.
 const file=path.resolve(__dirname,'../runtime/main.cjs'),m=new Module(file,module);m.filename=file;m.paths=module.paths;const local=Module.createRequire(file);m.require=id=>id==='electron'?{safeStorage:{isEncryptionAvailable:()=>true,encryptString:s=>Buffer.from(s),decryptString:b=>b.toString()}}:local(id);
 let source=await fs.readFile(file,'utf8');source=source.replace("root=path.resolve(__dirname,'..')","root="+JSON.stringify(dir));m._compile(source,file);const api=m.exports;
 const session=id=>({userId:id,token:'token-'+id,refreshToken:'refresh-'+id,expiredAt:'2099-01-01T00:00:00Z',account:{scope:'marscode',username:'User '+id}});
 const frame={},sender={id:1,mainFrame:frame,isDestroyed:()=>false};let handler,changed,busy=false,windows=[],frozen=false;const e={sender,senderFrame:frame};
 const auth={environmentMainService:{userDataPath:dir},userContext:{userInfo:session('a'),setUserInfo(s){this.userInfo=s;auth.userInfoUpdatePromise=Promise.resolve();changed?.(s)}},userInfoUpdatePromise:Promise.resolve(),tokenManager:{cancelPendingRefresh(){}},onDidChangeUserInfo:fn=>(changed=fn,{dispose(){}}),logService:{warn(){}},oauthProvider:{getOauthProvider:async()=>({getAccountUrl:async()=>({})}),loginService:{login:async()=>session('b'),cancelLogin(){}}},loginWindowService:{hasPendingLogin:false},windowsMainService:{getWindows:()=>windows,getWindowByWebContents:s=>windows.find(w=>w.win.webContents===s)}};
 const w={id:1,win:{isDestroyed:()=>false,show(){},focus(){},webContents:sender}};windows=[w];sender.send=(_channel,msg)=>{if(!msg.id)return;if(msg.type==='freeze')frozen=true;if(msg.type==='release')frozen=false;queueMicrotask(()=>handler(e,{op:'report',probeId:msg.id,value:{ready:true,busy,frozen,identity:auth.userContext.userInfo.userId,historyOk:frozen,opened:msg.type==='openSession'}}))};
 await api.installAuth(auth,{handle:(_channel,fn)=>handler=fn});
 const request=async(r,from=sender)=>handler({sender:from,senderFrame:from.mainFrame},r);await request({op:'add'});return{api,request,auth,sender,setBusy:b=>busy=b,setWindows:ws=>windows=ws,w};
}
test('main bridge hot switch works; outstanding admission prevents switch',async t=>{const h=await harness(t),lease=await h.request({op:'admit'});assert.equal(lease.ok,true);const blocked=await h.request({op:'switch',id:'b'});assert.equal(blocked.error,'BUSY');assert.equal(h.auth.userContext.userInfo.userId,'a');await h.request({op:'releaseAdmission',lease:lease.value});assert.equal((await h.request({op:'switch',id:'b'})).ok,true);assert.equal(h.auth.userContext.userInfo.userId,'b')});
test('task completion clears busy state and closed windows disappear',async t=>{const h=await harness(t);await h.request({op:'taskStatus',busy:true,ready:true});assert.equal((await h.request({op:'state'})).value.busy,true);await h.request({op:'taskStatus',busy:false,ready:true});assert.equal((await h.request({op:'state'})).value.busy,false);const sender={id:2,mainFrame:{},isDestroyed:()=>false,send(){}},w={win:{isDestroyed:()=>false,webContents:sender}};h.setWindows([h.w,w]);await h.request({op:'taskStatus',busy:true,ready:true},sender);assert.equal((await h.request({op:'state'})).value.busy,true);h.setWindows([h.w]);assert.equal((await h.request({op:'state'})).value.busy,false)});
test('new window during freeze aborts before activation',async t=>{const h=await harness(t),send=h.sender.send;h.sender.send=(channel,msg)=>{if(msg.type==='freeze')h.setWindows([h.w,{win:{isDestroyed:()=>false,webContents:{id:2,send(){}}}}]);send(channel,msg)};assert.equal((await h.request({op:'switch',id:'b'})).error,'TASK_STATE_UNAVAILABLE');assert.equal(h.auth.userContext.userInfo.userId,'a')});
test('task observations preserve first association and deduplicate usage',async t=>{const h=await harness(t);const s=[{id:'task',title:'Task',status:'done'}];await h.request({op:'observe',identity:'a',sessions:s,usage:[{id:'turn',sessionId:'task',total:12}]});await h.request({op:'observe',identity:'b',sessions:s});await h.request({op:'observe',identity:'a',sessions:s,usage:[{id:'turn',sessionId:'task',total:13}]});const state=(await h.request({op:'state'})).value;assert.equal(state.sessions[0].accountId,'a');assert.equal(state.usageRecords.length,1);assert.equal(state.usageRecords[0].total,13);assert.doesNotMatch(JSON.stringify(state),/token-a|refresh-a/)});

test('switch waits for native session cache to reload instead of immediately rolling back',async t=>{
 const h=await harness(t),send=h.sender.send;let checks=0;
 h.sender.send=(channel,msg)=>{
  if(msg.type==='verify'&&msg.expected==='b'&&++checks<=2){
   queueMicrotask(()=>h.request({op:'report',probeId:msg.id,value:{ready:true,busy:false,frozen:true,identity:'b',historyOk:false}}));return;
  }
  send(channel,msg);
 };
 const result=await h.request({op:'switch',id:'b'});
 assert.equal(result.ok,true,JSON.stringify(result));assert.equal(h.auth.userContext.userInfo.userId,'b');assert.ok(checks>=3);
});

test('check-in batch preserves disabled and failed reasons on each account',async t=>{
 const h=await harness(t);
 h.api.installEntitlement({_postApi:async()=>({total_balance:5}),_buildRequestConfig:token=>({headers:{testToken:token}}),_applyUgDeviceHeaders(){},iCubeBaseTTNetService:{fetchWithHeaders:async r=>r.headers.testToken==='token-a'?{status:200,data:{enable:false}}:{status:429,data:{message:'secret-token'}}}},async route=>route);
 const r=await h.request({op:'checkinAll'});assert.equal(r.ok,true);
 assert.equal(r.value[0].state,'inactive');assert.equal(r.value[1].state,'failed');assert.equal(r.value[1].httpStatus,429);
 const state=(await h.request({op:'state'})).value;
 assert.equal(state.accounts.find(x=>x.id==='b').checkin.httpStatus,429);assert.doesNotMatch(JSON.stringify(r),/secret-token/);
});
