const{test}=require('node:test');const assert=require('node:assert/strict');const{safeError}=require('../runtime/main.cjs');
test('backend errors never expose request headers or tokens',()=>{assert.equal(safeError(Error('request failed Authorization: Bearer secret-token')),'OPERATION_FAILED');assert.equal(safeError(Error('BUSY')),'BUSY')});
