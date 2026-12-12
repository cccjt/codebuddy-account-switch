const {test}=require('node:test'),assert=require('node:assert/strict');
test('checkin notifications distinguish new rewards, already claimed, and failures',()=>{
 const {checkinNotice}=require('../extension/checkin-notice.cjs');
 let notice=checkinNotice({claimed:2,already:1,failed:0,credit:200,creditKnown:true,total:3});
 assert.equal(notice.warning,false);assert.match(notice.message,/签到成功.*2 个账号.*200 积分/);assert.match(notice.message,/已签到 1/);
 notice=checkinNotice({claimed:0,already:2,failed:0,credit:0,total:2});assert.doesNotMatch(notice.message,/签到成功|获得/);assert.match(notice.message,/今日已签到/);
 notice=checkinNotice({claimed:1,already:0,failed:1,credit:100,creditKnown:true,total:2});assert.equal(notice.warning,true);assert.match(notice.message,/未完成 1/);
 notice=checkinNotice({claimed:0,already:0,failed:2,credit:0,total:2});assert.equal(notice.warning,true);assert.doesNotMatch(notice.message,/签到成功/);
});

test('successful checkin distinguishes a pending balance refresh from a failed claim',()=>{
 const {checkinNotice}=require('../extension/checkin-notice.cjs');
 const notice=checkinNotice({claimed:1,already:0,failed:0,total:1,credit:100,creditKnown:true,balancePending:1});
 assert.match(notice.message,/签到成功/);assert.match(notice.message,/余额待刷新/);
 assert.equal(notice.warning,true);
});
