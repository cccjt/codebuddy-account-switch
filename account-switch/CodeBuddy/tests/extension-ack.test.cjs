const{test}=require('node:test'),assert=require('node:assert/strict');
test('pinned harness acknowledgement preserves native callback and captures owner before async work',async()=>{
 const vm=require('node:vm'),path=require('node:path'),p=await require('../tools/profile.cjs').profile(path.resolve(__dirname,'..')),edit=p.files.find(f=>f.path==='extensions/genie/out/extension/index.js').edits.find(e=>e.find.startsWith('async promptOnce'));
 const calls=[],owner={accountId:'one',identity:'one:'},auth={current:'one'};let ack;
 const context={require:()=>({capture:source=>{calls.push(['capture',source.inputs.authSource.current]);return owner},ack:(dir,source,before,turn)=>calls.push(['ack',source.inputs.authSource.current,before.accountId,turn.requestId])})};
 const suffix='this.lifecycle.confirmReady(eu),null==(ep=null==eh?void 0:eh.onPromptAck)||ep.call(eh,ed)}})}catch(ed){throw ed}}';
 vm.runInNewContext('class Host{'+edit.replace+suffix+'};this.Host=Host',context);const host=new context.Host();host.inputs={authSource:auth};host.lifecycle={confirmReady:()=>calls.push(['native-ready'])};host.requireTurnTracker=()=>({prompt:async(a,b,c,hooks)=>{ack=hooks.onPromptAck;await new Promise(r=>setImmediate(r));ack({requestId:'canonical'});return{stopReason:'end_turn'}}});
 const pending=host.promptOnce('session',[],null,{onPromptAck:()=>calls.push(['native-ack'])});auth.current='two';await pending;
 assert.deepEqual(calls,[['capture','one'],['ack','two','one','canonical'],['native-ready'],['native-ack']]);
});
