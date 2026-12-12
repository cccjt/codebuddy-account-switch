/* Browser-only integration tests: the DOM is real, only the backend is simulated. */
(async()=>{
 const output=document.getElementById('result'),passed=[];
 const assert=(ok,message)=>{if(!ok)throw Error(message);passed.push(message)};
 const sleep=ms=>new Promise(r=>setTimeout(r,ms));
 const item=document.querySelector('.action-menu-item'),label=item.querySelector('.action-label');
 let current='A',busy=false,rejectSwitch=false,switches=0,managed=0,parentClicks=0;
 const readState=async()=>({currentId:current,phase:'idle',busy,recovery:false,loginPending:false,accounts:[{id:'A',name:'180****4520'},{id:'B',name:'测试账号 B'},{id:'C',name:'已失效账号',needsLogin:true}]});
 const action={label:'180****4520',run:async payload=>{if(payload.cbmaManage){managed++;return}if(payload.cbmaSelect){switches++;if(rejectSwitch)throw Error('BUSY');current=payload.cbmaSelect;return readState()}}};
 item.addEventListener('click',()=>parentClicks++);
 const mounted=mountMenu({item,label,action,readState});
 try{
  await sleep(50);
  const select=item.querySelector('select'),button=item.querySelector('button');
  assert(!!select&&!!button,'原生 select 与右侧管理按钮已创建');
  assert(getComputedStyle(select).appearance!=='none','宿主全局样式不会隐藏原生下拉箭头');
  assert(select.value==='A'&&select.options.length===3,'列表来自账号库且当前账号正确选中');
  assert(select.options[2].disabled,'失效账号不可选');
  assert(button.getBoundingClientRect().left>select.getBoundingClientRect().right,'管理入口位于下拉框右侧');
  button.click();await sleep(20);assert(managed===1&&parentClicks===0&&switches===0,'管理按钮独立打开设置，不触发整行或切换');
  select.value='B';select.dispatchEvent(new Event('change',{bubbles:true}));await sleep(50);
  assert(current==='B'&&switches===1&&select.value==='B'&&!select.disabled,'select 更改直接切换并恢复可用状态');
  for(const id of ['A','B','A']){select.value=id;select.dispatchEvent(new Event('change',{bubbles:true}));await sleep(30)}
  assert(item.querySelectorAll('select').length===1&&item.querySelectorAll('.cbma-manage').length===1,'反复切换不累加下拉框与管理入口');
  select.value='B';select.dispatchEvent(new Event('change',{bubbles:true}));await sleep(30);
  busy=true;await sleep(2200);assert(select.disabled,'任务忙碌时下拉框禁用');
  const count=switches;select.value='A';select.dispatchEvent(new Event('change',{bubbles:true}));await sleep(20);assert(switches===count,'禁用状态不发送切换请求');
  busy=false;await sleep(2200);rejectSwitch=true;
  select.value='A';select.dispatchEvent(new Event('change',{bubbles:true}));await sleep(50);
  assert(current==='B'&&select.value==='B'&&!select.disabled,'切换失败后恢复原选中账号');
  rejectSwitch=false;mounted.dispose();
  output.textContent='PASS '+passed.length+'\n'+passed.join('\n');document.title='PASS — 账号菜单验证';
 }catch(e){mounted.dispose();output.textContent='FAIL: '+e.message+'\n'+passed.join('\n');document.title='FAIL — 账号菜单验证'}
})();
