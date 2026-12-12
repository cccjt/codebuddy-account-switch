'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict');
function fixture(){
 const item={show(){this.visible=true},dispose(){this.disposed=true}},calls=[];
 const vscode={StatusBarAlignment:{Right:2},window:{createStatusBarItem(...args){calls.push(args);return item}}};
 const status=require('../extension/account-status.cjs').createAccountStatus(vscode);
 return{item,calls,status};
}
test('right status bar follows the active account, rounds credits, and opens account management',()=>{
 const {status,item,calls}=fixture();assert.equal(calls[0][1],2);assert.equal(item.visible,true);
 status.update({currentId:'b',accounts:[{id:'a',name:'甲',usage:{usageLeft:'100'}},{id:'b',name:'乙',usage:{usageLeft:'689.150006599999'}}]});
 assert.equal(item.text,'$(account) 乙 · 积分 689');assert.equal(item.command,'cbMultiAccount.settings');
 status.update({currentId:'a',accounts:[{id:'a',name:'甲',usage:{usageLeft:'0'}}]});assert.equal(item.text,'$(account) 甲 · 积分 0');
 status.dispose();assert.equal(item.disposed,true);
});
test('missing balance, logout and connection failure never show the previous account balance',()=>{
 const {status,item}=fixture();
 status.update({currentId:'a',accounts:[{id:'a',name:'甲',usage:{usageLeft:'100'}}]});
 status.update({currentId:'b',accounts:[{id:'b',name:'乙'}]});assert.equal(item.text,'$(account) 乙 · 积分 —');
 status.update({accounts:[]});assert.match(item.text,/未登录/);assert.doesNotMatch(item.text,/100|乙/);
 status.unavailable();assert.match(item.text,/账号未连接/);
});
test('account names cannot inject icons or multiline text into the status bar',()=>{
 const {status,item}=fixture();status.update({currentId:'a',accounts:[{id:'a',name:'A\n$(sync~spin)\u202eB',usage:{usageLeft:''}}]});
 assert.doesNotMatch(item.text,/\n|\u202e|\$\(sync/);assert.match(item.text,/积分 —/);
});
