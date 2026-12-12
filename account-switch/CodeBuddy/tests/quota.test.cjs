const{test}=require('node:test'),assert=require('node:assert/strict');let normalize;try{({normalizeQuota:normalize}=require('../runtime/quota.cjs'))}catch{}
test('official percent is consumed quota, not remaining; reset uses Unix seconds',()=>{assert.equal(typeof normalize,'function');const r=normalize([{id:'deepseek',name:'DeepSeek'}],{items:[{model:'deepseek',percent:75.5,resetAt:2000000000}]},1700000000000);assert.equal(r[0].remaining,24.5);assert.equal(r[0].resetAt,2000000000000);assert.equal(r[0].status,'available')});
test('missing and invalid official quota never become a full allowance',()=>{assert.equal(typeof normalize,'function');const models=['a','b','c','d'].map(id=>({id}));const r=normalize(models,{items:[{model:'b',percent:null,resetAt:2000000000},{model:'c',percent:-1,resetAt:2000000000},{model:'d',percent:'20',resetAt:2000000000}]},1700000000000);assert.deepEqual(r.map(x=>x.id),['d']);assert.equal(r[0].remaining,80)});
test('shared model pools retain explicit linkage and stale cycles never infer reset',()=>{assert.equal(typeof normalize,'function');const r=normalize([{id:'m1'},{id:'m2'},{id:'m3'}],{items:[{model:'m1',sharedModels:['m2'],percent:100,resetAt:2000000000},{model:'m3',percent:10,resetAt:1600000000}]},1700000000000);assert.equal(r[0].remaining,0);assert.deepEqual(r.map(x=>x.id),['m1','m3']);assert.deepEqual(r[0].shared,['m1','m2']);assert.equal(r[1].status,'expired');assert.equal(r[1].remaining,null)});
test('normalization returns whitelisted fields and deduplicates model IDs',()=>{assert.equal(typeof normalize,'function');const r=normalize([{id:'m',name:'Model',token:'SECRET'},{id:'m'}],{items:[{model:'m',percent:10,resetAt:0,token:'SECRET'}]},Date.now());assert.equal(r.length,1);assert.equal(r[0].remaining,90);assert.equal(r[0].resetAt,null);assert.ok(!JSON.stringify(r).includes('SECRET'))});
test('quota read rejects responses crossing account or enterprise identity changes',async()=>{
 const{readCurrentQuota}=require('../runtime/quota.cjs');let n=0;const port={getUserInfo:async()=>++n===1?{userId:'a'}:{userId:'b'},getModels:async()=>[{id:'m'}],getQuota:async()=>({items:[]})};await assert.rejects(readCurrentQuota(port),/QUOTA_ACCOUNT_CHANGED/);n=0;port.getUserInfo=async()=>++n===1?{userId:'a',enterpriseId:'org1'}:{userId:'a',enterpriseId:'org2'};await assert.rejects(readCurrentQuota(port),/QUOTA_ACCOUNT_CHANGED/);
});
test('quota read uses current official catalog and login state without exposing credentials',async()=>{
 const{readCurrentQuota}=require('../runtime/quota.cjs');let requested;const port={getUserInfo:async()=>({userId:'a',userNickname:'name',accessToken:'SECRET'}),getModels:async()=>[{id:'m',name:'Model',apiKey:'SECRET'},{id:'m'},{}],getQuota:async ids=>{requested=ids;return{items:[],ageMs:10000}}};const result=await readCurrentQuota(port);assert.deepEqual(requested,['m']);assert.equal(result.result.ageMs,10000);assert.ok(!JSON.stringify(result).includes('SECRET'));port.getUserInfo=async()=>({});await assert.rejects(readCurrentQuota(port),/QUOTA_LOGIN_REQUIRED/);
});
test('pinned webview integration appends quota immediately after history and preserves disposal',async()=>{
 const{profile}=require('../tools/profile.cjs'),path=require('node:path'),vm=require('node:vm');const p=await profile(path.resolve(__dirname,'..')),edits=p.files.find(f=>f.path.endsWith('main.aacd8a2c.js')).edits;
 const React={createElement:(type,props,...children)=>({type,props,children})},ctx={rU:null,rz:null,l:null,ak:'idle',r0:'a',C:{default:React,useMemo:fn=>fn(),useRef:value=>({current:value}),useEffect:()=>{}},az:'history',aG:{historyIcon:true},aQ:{toggle(){}},n(){throw Error('not mounted')}};vm.runInNewContext(edits[1].replace+'let '+edits[0].replace+';return aK;}var aK=tG();',ctx);assert.equal(ctx.aK[0].id,'question-history');assert.equal(ctx.aK[1].id,'cbma-model-quota');assert.equal(ctx.aK[1].label,'模型剩余额度');assert.equal(typeof ctx.aK[1].icon.props.ref,'function');ctx.aK[1].icon.props.ref(null);
});

test('only directly reported consumed models appear, including exhausted and fractional usage',()=>{
 const models=['unused','missing','used','exhausted','shared-alias','tiny'].map(id=>({id}));
 const result={items:[{model:'unused',percent:0,resetAt:2000000000},{model:'used',percent:25,resetAt:2000000000,sharedModels:['shared-alias']},{model:'exhausted',percent:100,resetAt:2000000000},{model:'tiny',percent:0.001,resetAt:2000000000}]};
 assert.deepEqual(normalize(models,result,1700000000000).map(r=>r.id),['used','exhausted','tiny']);
 assert.deepEqual(normalize(models,{items:[]}),[]);
 assert.deepEqual(normalize([{id:'unused'}],result,1700000000000),[]);
});

test('current model is retained without official data, while other unused models stay hidden',()=>{
 const models=[{id:'current',name:'DeepSeek'},{id:'unused'}];
 const rows=normalize(models,{items:[]},1700000000000,'current');
 assert.equal(rows.length,1);assert.equal(rows[0].id,'current');assert.equal(rows[0].current,true);assert.equal(rows[0].remaining,null);assert.equal(rows[0].status,'unavailable');
 const zero=normalize(models,{items:[{model:'current',percent:0,resetAt:2000000000}]},1700000000000,'current');assert.equal(zero[0].remaining,100);
});
test('current model can use an explicitly linked shared pool, never an unrelated pool',()=>{
 const rows=normalize([{id:'current'},{id:'pool'}],{items:[{model:'pool',sharedModels:['current'],percent:25,resetAt:2000000000}]},1700000000000,'current');
 assert.equal(rows[0].current,true);assert.equal(rows[0].remaining,75);assert.deepEqual(rows[0].shared,['pool','current']);
});
test('quota request includes current model outside catalog and discards model changes in flight',async()=>{
 const{readCurrentQuota}=require('../runtime/quota.cjs');let active={id:'current',name:'DeepSeek',conversationId:'task1'},requested;
 const port={getUserInfo:async()=>({userId:'a'}),getModels:async()=>[{id:'other'}],getActiveModel:()=>active,getQuota:async ids=>{requested=ids;return{items:[]}}};
 const data=await readCurrentQuota(port);assert.ok(requested.includes('current'));assert.equal(data.activeModelId,'current');assert.equal(data.models.find(m=>m.id==='current').name,'DeepSeek');
 port.getQuota=async()=>{active={id:'next',conversationId:'task1'};return{items:[]}};await assert.rejects(readCurrentQuota(port),/QUOTA_MODEL_CHANGED/);
 active={id:'same',conversationId:'task1'};port.getQuota=async()=>{active={id:'same',conversationId:'task2'};return{items:[]}};await assert.rejects(readCurrentQuota(port),/QUOTA_MODEL_CHANGED/);
});

test('missing official data uses labelled local estimates, official corrections always take precedence',()=>{
 const local=[{id:'m',total:1500,calls:2,remaining:65,status:'estimated',resetAt:2000000000000,intervals:1}];
 const row=normalize([{id:'m'}],{items:[],local},1700000000000)[0];assert.equal(row.remaining,65);assert.equal(row.status,'estimated');assert.equal(row.local.total,1500);
 const official=normalize([{id:'m'}],{items:[{model:'m',percent:50,resetAt:2000000000}],local},1700000000000)[0];assert.equal(official.remaining,50);assert.equal(official.status,'available');
 const learning=normalize([{id:'m'}],{items:[],local:[{...local[0],status:'learning',remaining:null}]},1700000000000)[0];assert.equal(learning.remaining,null);assert.equal(learning.local.calls,2);
});
test('quota bridge preserves only safe local consumption fields',async()=>{
 const {readCurrentQuota}=require('../runtime/quota.cjs');const data=await readCurrentQuota({getUserInfo:async()=>({userId:'a'}),getModels:async()=>[{id:'m'}],getQuota:async()=>({items:[],local:[{id:'m',total:100,calls:1,status:'learning',remaining:null,token:'SECRET'}],officialUnavailable:true})});
 assert.equal(data.result.local[0].total,100);assert.equal(data.result.officialUnavailable,true);assert.ok(!JSON.stringify(data).includes('SECRET'));
});
