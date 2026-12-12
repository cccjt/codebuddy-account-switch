'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict');
const {normalizeUsage,runCheckin}=require('../runtime/usage.cjs');
test('official missing balance remains unknown; zero and fractional values retained internally',()=>{assert.equal(normalizeUsage({code:0}).usageLeft,null);assert.equal(normalizeUsage({total_balance:0,balance_summary:[]}).usageLeft,0);assert.equal(normalizeUsage({total_balance:1033.43,balance_summary:[]}).usageLeft,1033.43);assert.throws(()=>normalizeUsage({code:123}),/API_REJECTED/)});
test('check-in success survives balance refresh failure',async()=>{const r=await runCheckin({status:async()=>({enable:true,checked_in:false}),claim:async()=>({code:0}),refresh:async()=>{throw Error('network')}});assert.equal(r.state,'claimed');assert.equal(r.balanceUpdated,false)});
test('already checked in does not claim twice and refreshes balance',async()=>{let claim=0;const r=await runCheckin({status:async()=>({enable:true,checked_in:true}),claim:async()=>claim++,refresh:async()=>({usageLeft:2})});assert.equal(claim,0);assert.equal(r.state,'already');assert.equal(r.balanceUpdated,true)});
test('malformed check-in response is never presented as success',async()=>{await assert.rejects(runCheckin({status:async()=>({enable:true,checked_in:false}),claim:async()=>({code:'0'}),refresh:async()=>{}}),/PROTOCOL/)});

test('official did_checked_in status is already signed, even when enable is false',async()=>{
 let claims=0;const r=await runCheckin({status:async()=>({enable:false,did_checked_in:true}),claim:async()=>{claims++},refresh:async()=>({usageLeft:5})});
 assert.equal(r.state,'already');assert.equal(claims,0);
});
test('disabled signup without a checked_in field is not a failure',async()=>{
 const r=await runCheckin({status:async()=>({enable:false}),claim:async()=>{throw Error('must not claim')}});
 assert.equal(r.state,'inactive');assert.equal(r.reason,'disabled');
});
test('native successful claim without code is accepted',async()=>{
 const r=await runCheckin({status:async()=>({enable:true,checked_in:false}),claim:async()=>({}),refresh:async()=>({usageLeft:5})});assert.equal(r.state,'claimed');
});
test('business rejection retains its safe numeric code; no raw response message is exposed',async()=>{
 await assert.rejects(runCheckin({status:async()=>({enable:true,checked_in:false}),claim:async()=>({code:12345,message:'secret-token'})}),e=>e.message==='API_REJECTED'&&e.businessCode===12345&&!JSON.stringify(e).includes('secret-token'));
});
test('after a rejected claim, signed status is already signed rather than a new reward',async()=>{
 let calls=0;const r=await runCheckin({status:async()=>++calls===1?{enable:true,checked_in:false}:{did_checked_in:true},claim:async()=>({code:5}),refresh:async()=>({usageLeft:5})});assert.equal(r.state,'already');
});
test('official unavailable code skips claim; auth failure is not treated as disabled',async()=>{
 const r=await runCheckin({status:async()=>({code:9090})});assert.equal(r.state,'inactive');assert.equal(r.reason,'unavailable');
 await assert.rejects(runCheckin({status:async()=>({code:1002,enable:false})}),e=>e.message==='RELOGIN_REQUIRED'&&e.businessCode===1002);
});
test('a claim transport failure with unconfirmed status is explicitly uncertain',async()=>{
 let calls=0;const r=await runCheckin({status:async()=>{if(++calls===1)return{enable:true,checked_in:false};throw Error('NETWORK_ERROR')},claim:async()=>{throw Error('REQUEST_TIMEOUT')}});
 assert.equal(r.state,'uncertain');assert.equal(r.error,'REQUEST_TIMEOUT');
});
