'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict');
const {createCheckinFeedback}=require('../runtime/checkin-feedback.cjs');
const feedback=createCheckinFeedback();
test('already and inactive results are informational and do not become failures',()=>{
 const r=feedback.summary([{id:'a',state:'already',balanceUpdated:true},{id:'b',state:'inactive',reason:'disabled'}],[{id:'a',phone:'180****20'},{id:'b',phone:'133****00'}]);
 assert.equal(r.severity,1);assert.match(r.message,/今日已签到 1 个/);assert.match(r.message,/无需签到 1 个/);assert.doesNotMatch(r.message,/未完成|失败/);assert.match(r.message,/133\*\*\*\*00：无需签到（官方未开放签到）/);
});
test('successful, failed and uncertain accounts have separate reasons',()=>{
 const r=feedback.summary([{id:'a',state:'claimed',balanceUpdated:false},{id:'b',state:'failed',error:'RELOGIN_REQUIRED'},{id:'c',state:'uncertain',error:'REQUEST_TIMEOUT'}],[{id:'a',phone:'180****20'},{id:'b',phone:'133****00'},{id:'c',phone:'186****18'}]);
 assert.equal(r.severity,2);assert.match(r.message,/成功 1 个/);assert.match(r.message,/失败 1 个/);assert.match(r.message,/待确认 1 个/);assert.match(r.message,/积分刷新失败/);assert.match(r.message,/133\*\*\*\*00：签到失败：登录态已过期/);assert.match(r.message,/186\*\*\*\*18：结果待确认/);
});
test('safe numeric HTTP and business errors are shown, untrusted response messages are ignored',()=>{
 assert.match(feedback.detail({state:'failed',error:'API_REJECTED',businessCode:12345,message:'secret-token'}),/12345/);
 assert.match(feedback.detail({state:'failed',error:'API_REJECTED',httpStatus:429}),/请求过于频繁/);
 assert.doesNotMatch(feedback.detail({state:'failed',error:'secret-token',message:'secret-token'}),/secret-token/);
});
