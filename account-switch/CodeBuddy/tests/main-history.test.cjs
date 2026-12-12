'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs/promises'),os=require('node:os'),path=require('node:path'),vm=require('node:vm'),{createRequire}=require('node:module');
const {Vault}=require('../runtime/vault.cjs'),{accountDirectory}=require('../runtime/profile-storage.cjs');
async function fixture(t,fail=false){
 const root=await fs.mkdtemp(path.join(os.tmpdir(),'cbma-skip-history-'));t.after(()=>fs.rm(root,{recursive:true,force:true}));
 const s=id=>({account:{uid:id},auth:{accessToken:'fake-'+id}}),codec={encrypt:async x=>Buffer.from(x).toString('base64'),decrypt:async x=>Buffer.from(x,'base64').toString()};
 const vault=new Vault(accountDirectory(path.join(root,'data'),path.join(root,'profile')),codec);await vault.upsert(s('a'));await vault.upsert(s('b'));
 const auth={currentSession:s('a'),encryptionService:codec,initialized:Promise.resolve(),apiClient:{rememberEnterpriseId(){}},authProvider:{refreshSession:async x=>x},getCurrentSession(){return this.currentSession},async getCurrentSessionAsync(){return this.currentSession},async storeSession(){},onDidChangeSession(){},_onDidChangeSession:{fire(){}},scheduleRefresh(){},login(){},logout(){},switchAccount(){}};
 const preferred={preferredConversationId:'legacy'},binds=[],resumes=[];
 const runtime={primarySurfaceId:'window',service:{started:true,async request(op,args){if(op==='cbma.status')return{adapter:1,ready:true,busy:false,currentConversationId:'legacy',accountId:auth.currentSession.account.uid};resumes.push(args.conversationId);throw Error('must not resume skipped legacy history')}}};
 const host={environmentMainService:{userDataPath:path.join(root,'profile')},nativeChatWindows:{all:()=>[runtime]},nativeChatWindowAuthority:()=>'',nativeChatStateOf:()=>preferred,codeBuddySessionService:{_runtimeOverlay:{entries:new Map()}},logService:{info(){},warn(){}}};
 const journal={version:1,from:'a',to:'b',rows:[],skipped:[{id:'legacy',owner:'a',reason:'HISTORY_PROVIDER_UNSUPPORTED'}]};
 class Catalog{async prepare(){return journal}async apply(){}async restore(){}async verify(){}async finish(){}}
 const file=path.join(__dirname,'../runtime/main.cjs'),nativeRequire=createRequire(file),module={exports:{}};
 vm.runInNewContext(await fs.readFile(file,'utf8'),{module,__dirname:path.join(root,'runtime'),process,setTimeout,clearTimeout,setInterval:()=>({unref(){}}),require:id=>id==='./catalog.cjs'?{Catalog}:id==='./checkin.cjs'?{BatchCheckin:class{async run(){}},createCheckinApi:()=>({}),scheduleDaily:()=>()=>{}}:id==='electron'?{app:{once(){}}}:nativeRequire(id)});
 const installed=await module.exports.install({auth,host,ipcMain:{handle(){}},reconfigure:async()=>{binds.push(preferred.preferredConversationId);if(fail&&auth.currentSession.account.uid==='b')throw Error('bind failed')}});
 return{installed,auth,preferred,binds,resumes};
}
test('skipped selected history is cleared before rebind and never resumed under another account',async t=>{
 const f=await fixture(t);await f.installed.dispatch({op:'switch',id:'b'});assert.equal(f.auth.currentSession.account.uid,'b');assert.deepEqual(f.binds,[undefined]);assert.deepEqual(f.resumes,[]);
});
test('failed switching restores the skipped original selection when rolling back',async t=>{
 const f=await fixture(t,true);await assert.rejects(f.installed.dispatch({op:'switch',id:'b'}),/bind failed/);assert.equal(f.auth.currentSession.account.uid,'a');assert.deepEqual(f.binds,[undefined,'legacy']);assert.equal(f.preferred.preferredConversationId,'legacy');
});
