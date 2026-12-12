const{test}=require('node:test'),assert=require('node:assert/strict');
const{projectQuota}=require('../runtime/local-quota.cjs');
test('missing credits are distinct from zero, partially recorded credits stay labelled',()=>{
 const now=Date.now(),r={key:'r',modelId:'m',at:now,total:100,credit:null},row=records=>projectQuota(records,[],['m'],now)[0];
 assert.equal(row([r]).credit,null);assert.equal(row([{...r,credit:0}]).credit,0);
 const partial=row([r,{...r,key:'r2',credit:78.33}]);assert.equal(partial.credit,78.33);assert.equal(partial.creditIncomplete,true);
 assert.equal(row([{...r,credit:78.33}]).creditIncomplete,false);
});
