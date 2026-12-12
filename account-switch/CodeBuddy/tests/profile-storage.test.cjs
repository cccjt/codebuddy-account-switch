'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict'),path=require('node:path');
test('regular profile keeps existing vault; isolated profiles never share it',()=>{
 const {accountDirectory}=require('../runtime/profile-storage.cjs');
 const data=path.resolve('fixture/data'),regular=path.resolve('fixture/CodeBuddy CN'),isolated=path.resolve('fixture/smoke');
 assert.equal(accountDirectory(data,regular,regular),data);
 const other=accountDirectory(data,isolated,regular);
 assert.notEqual(other,data);assert.equal(other,accountDirectory(data,isolated,regular));
 assert.notEqual(other,accountDirectory(data,path.resolve('fixture/another'),regular));
 assert.ok(other.startsWith(path.join(data,'account-profiles')+path.sep));
});
test('unknown encryption profile refuses to use the shared vault',()=>{
 const {accountDirectory}=require('../runtime/profile-storage.cjs');
 assert.throws(()=>accountDirectory('data',undefined,'regular'),/PROFILE_UNAVAILABLE/);
 assert.throws(()=>accountDirectory('data','relative','regular'),/PROFILE_UNAVAILABLE/);
});
