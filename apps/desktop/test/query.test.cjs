const {test}=require('node:test'),assert=require('node:assert/strict');
const {JSDOM}=require('jsdom');
const {validateQuery,domQuery}=require('../src/after-sales-query.cjs');
const base={kind:'current',field:'afterSaleId',value:'',sourceCompany:'演示公司'};
test('latest collection rejects historical tasks, arbitrary inputs and unbounded queries',()=>{
 assert.throws(()=>validateQuery({...base,kind:'history'},true),/只允许最新/);
 assert.throws(()=>validateQuery(base,true),/只允许最新/);
 assert.throws(()=>validateQuery({...base,value:'<script>'}));assert.throws(()=>validateQuery({...base,page:-1}));
 assert.equal(validateQuery({...base,from:'2026-11-04T00:00:00Z',until:'2026-11-04T01:00:00Z'},true).page,1);
 assert.equal(validateQuery({...base,kind:'history',value:'85110001'}).kind,'history');
});
function dom(html,url){const d=new JSDOM(html,{runScripts:'outside-only',url});Object.defineProperty(d.window.HTMLElement.prototype,'innerText',{get(){return this.textContent;}});d.window.HTMLElement.prototype.getClientRects=()=>[{}];return d;}
test('a disposed ERP frame does not hide the current after-sales list',async()=>{
 const {createReader}=require('../src/after-sales-query.cjs');
 const gone={get url(){throw new Error('Render frame was disposed');}};
 const current={url:'https://www.erp321.com/epaas',executeJavaScript:async()=>({hasList:true,legacy:false})};
 current.framesInSubtree=[gone,current];
 assert.equal(await createReader({mainFrame:current}).hasCurrent(),true);
});
test('background preparation does not navigate once a priority task starts during frame inspection',async()=>{
 const {createReader}=require('../src/after-sales-query.cjs');
 const d=dom('<button>售后（极速版）</button>','https://www.erp321.com/epaas');
 let canContinue=true, clicks=0;
 d.window.document.querySelector('button').onclick=()=>clicks++;
 const frame={url:'https://www.erp321.com/epaas',parent:null,executeJavaScript:async script=>{
  const result=d.window.eval(script);
  if(script.includes('"state"'))canContinue=false;
  return result;
 }};
 frame.framesInSubtree=[frame];
 try {
  assert.equal(await createReader({mainFrame:frame}).openCurrent(()=>canContinue),false);
  assert.equal(canContinue,false);
  assert.equal(clicks,0);
 }finally{d.window.close();}
});
test('navigation skips hidden duplicate shortcuts and opens the visible express list',()=>{
 const d=dom('<div class="groupItemWrap" style="visibility:hidden"><span>售后（极速版）</span></div><button>售后（极速版）</button>');
 const clicks=[];
 d.window.document.querySelector('div').onclick=()=>clicks.push('hidden');
 d.window.document.querySelector('button').onclick=()=>clicks.push('visible');
 try{
  assert.equal(d.window.eval(`(${domQuery.toString()})('navigate',{kind:'current'})`).opened,true);
  assert.deepEqual(clicks,['visible']);
 }finally{d.window.close();}
});
test('a verified list can become ready without a successful menu click',async()=>{
 const {createReader}=require('../src/after-sales-query.cjs');
 const d=dom('<p>演示公司 [客服]</p><button>搜索</button><table hidden><thead><tr><th>售后单号</th><th>内部订单号</th></tr></thead></table><div>共0条</div>');
 const table=d.window.document.querySelector('table');
 let navigationAttempts=0;
 const frame={url:'https://www.erp321.com/epaas',executeJavaScript:async script=>{
  if(script.includes(')("navigate",')){
   assert.equal(++navigationAttempts,1);
   table.hidden=false;
   return {opened:false};
  }
  if(script.includes(')("state",')&&table.hidden)return {hasList:false};
  return d.window.eval(script);
 }};
 frame.framesInSubtree=[frame];
 try{
  const result=await createReader({mainFrame:frame},async()=>({state:'authenticated',sourceCompany:base.sourceCompany})).query(base);
  assert.deepEqual(result.records,[]);
  assert.equal(navigationAttempts,1);
 }finally{d.window.close();}
});
test('query only clicks safe search controls and never financial operation buttons',()=>{
 const d=dom('<table><thead><tr><th>售后单号</th><th>内部订单号</th></tr></thead></table><input placeholder="请输入售后单号"><button id="search">搜索</button><button id="refund">同意退款</button><button id="receipt">确认收货</button>');
 let searched=0,financial=0;d.window.document.querySelector('#search').onclick=()=>searched++;for(const id of ['refund','receipt'])d.window.document.getElementById(id).onclick=()=>financial++;
 const r=d.window.eval(`(${domQuery.toString()})('query',${JSON.stringify({...base,value:'85110001'})})`);
 assert.equal(r.queried,true);assert.equal(searched,1);assert.equal(financial,0);assert.equal(d.window.document.querySelector('input').value,'85110001');
});
test('unrecognized date filtering fails explicitly rather than falsely reporting latest success',()=>{
 const d=dom('<table><thead><tr><th>售后单号</th><th>内部订单号</th></tr></thead></table><button>搜索</button>');
 const r=d.window.eval(`(${domQuery.toString()})('query',${JSON.stringify({...base,from:'2026-11-04T00:00:00Z',until:'2026-11-04T01:00:00Z'})})`);assert.match(r.error,/采集已停止/);
});
test('virtualized table scroll is required to collect all rows, not just the initial three',async()=>{
 const {createReader}=require('../src/after-sales-query.cjs');
 const d=dom('<p>演示公司 [客服]</p><button>售后（极速版）</button><input placeholder="开始时间"><input placeholder="结束时间"><button>搜索</button><div id="scroll" style="overflow-y:auto"><table><thead><tr><th>售后单号</th><th>内部订单号</th><th>申请时间</th></tr></thead><tbody></tbody></table></div><div>共50条 50 条/页</div><div class="ant-pagination-item-active" title="1">1</div><li class="ant-pagination-next ant-pagination-disabled"><button disabled></button></li>');
 const pane=d.window.document.getElementById('scroll'),body=d.window.document.querySelector('tbody');
 Object.defineProperty(pane,'clientHeight',{value:240});Object.defineProperty(pane,'scrollHeight',{value:4000});let top=0;
 const render=()=>{const first=Math.min(47,Math.floor(top/80));body.innerHTML=Array.from({length:3},(_,j)=>`<tr><td>${85110000+first+j}</td><td>${4400000+first+j}</td><td>2026-11-04 08:00:00</td></tr>`).join('');};
 Object.defineProperty(pane,'scrollTop',{get:()=>top,set:v=>{top=v;render();}});render();
 const frame={url:'https://erp321.com/epaas',parent:null,executeJavaScript:script=>Promise.resolve(d.window.eval(script))};frame.framesInSubtree=[frame];
 const contents={mainFrame:frame,debugger:{isAttached:()=>true,sendCommand:async()=>undefined}};
 const result=await createReader(contents,async()=>({state:'authenticated',sourceCompany:base.sourceCompany})).query({...base,from:'2026-11-04T00:00:00Z',until:'2026-11-04T01:00:00Z'},true);
 assert.equal(result.records.length,50);assert.equal(new Set(result.records.map(v=>v.afterSaleId)).size,50);assert.equal(result.hasNext,false);
});
test('latest range stops at its time boundary, excludes future/old cases and refuses missing or unsorted application times',()=>{
 const {latestPage}=require('../src/after-sales-query.cjs');const row=at=>({fields:{申请时间:at}});
 const values=[row('2026-11-04 10:00:00'),row('2026-11-04 09:30:00'),row('2026-11-04 08:00:00')];
 const result=latestPage(values,'2026-11-04T01:00:00Z','2026-11-04T01:45:00Z',true);assert.equal(result.records.length,1);assert.equal(result.records[0].fields['申请时间'],'2026-11-04 09:30:00');assert.equal(result.hasNext,false);
 assert.throws(()=>latestPage([values[1],values[0]],'2026-11-04T00:00:00Z','2026-11-04T02:00:00Z',true),/暂停/);
 assert.throws(()=>latestPage([{fields:{}}],'2026-11-04T00:00:00Z','2026-11-04T02:00:00Z',true),/暂停/);
});
test('late list refresh during extraction does not publish the page',async()=>{
 const {createReader}=require('../src/after-sales-query.cjs');
 const {createListRequestTracker}=require('../src/request-watch.cjs');
 const watch=createListRequestTracker();
 const url='https://innerapi.scm121.com/api/inner/after-sale/page/list';
 const d=dom('<button>搜索</button><table><thead><tr><th>售后单号</th><th>内部订单号</th></tr></thead><tbody><tr><td>85110001</td><td>44110001</td></tr></tbody></table><div>共1条 50 条/页</div>');
 d.window.document.querySelector('button').onclick=()=>{watch.start(1,url,'POST','fetch');watch.finish(1,false);};
 const frame={url:'https://erp321.com/epaas',parent:null,executeJavaScript:async script=>{
  const result=d.window.eval(script);
  if(script.includes('function extractVisible'))watch.start(2,url,'POST','fetch');
  return result;
 }};
 frame.framesInSubtree=[frame];
 let published=false;
 const reader=createReader({mainFrame:frame},async()=>({state:'authenticated',sourceCompany:base.sourceCompany}),watch,()=>{published=true;});
 try{
  await assert.rejects(reader.query(base),/读取期间聚水潭列表已更新/);
  assert.equal(published,false);
 }finally{d.window.close();}
});
test('same sale panels reuse the verified row until a fresh lookup is requested',async()=>{
 const {createReader}=require('../src/after-sales-query.cjs');
 const {createListRequestTracker}=require('../src/request-watch.cjs');
 const watch=createListRequestTracker();
 const url='https://innerapi.scm121.com/api/inner/after-sale/page/list';
 const d=dom('<input placeholder="售后单号"><button>搜索</button><table><thead><tr><th>售后单号</th><th>内部订单号</th></tr></thead><tbody><tr><td>85110001</td><td>44110001</td></tr></tbody></table><div>共1条 50 条/页</div>');
 let searches=0;
 d.window.document.querySelector('button').onclick=()=>{
  watch.start(++searches,url,'POST','fetch');
  watch.finish(searches,false);
 };
 const frame={url:'https://erp321.com/epaas',parent:null,executeJavaScript:async script=>
  script.includes('function readAfterSalesPanel')?{content:'source detail'}:d.window.eval(script)};
 frame.framesInSubtree=[frame];
 const reader=createReader({mainFrame:frame},async()=>({state:'authenticated',sourceCompany:base.sourceCompany}),watch);
 const input={afterSaleId:'85110001',sourceCompany:base.sourceCompany};
 try{
  assert.equal((await reader.panel({...input,kind:'logs'})).fields['售后日志'],'source detail');
  assert.equal((await reader.panel({...input,kind:'goods'})).afterSaleId,input.afterSaleId);
  assert.equal(searches,1);
  await reader.panel({...input,kind:'refund',forceLookup:true});
  assert.equal(searches,2);
 }finally{d.window.close();}
});
test('logistics looks up the exact archived case when the current list has no matching row',async()=>{
 const {createReader}=require('../src/after-sales-query.cjs');
 const {createListRequestTracker}=require('../src/request-watch.cjs');
 const watch=createListRequestTracker(),requestUrl='https://innerapi.scm121.com/api/inner/after-sale/page/list';
 const sale='85110003',waybill='JD123456789';
 const current=dom('<input placeholder="售后单号"><button>搜索</button><table><thead><tr><th>售后单号</th><th>内部订单号</th></tr></thead></table><div>共0条</div>','https://erp321.com/epaas');
 const history=dom(`<div><div><div class="_jt_cell_head">售后单号</div><div class="_jt_cell_head">内部订单号</div><div class="_jt_cell_head">原订单快递单号</div></div>
  <div class="_jt_row"><div>${sale}</div><div>44110003</div><div><button>${waybill}</button></div></div></div><div>共1条</div>
  <section role="dialog" aria-label="物流轨迹" hidden><button class="ant-modal-close">关闭</button>
   <table><tbody><tr><td>2026-11-06 10:00</td><td>已发往目的地</td></tr></tbody></table></section>`,
  'https://erp321.com/app/service/aftersale/aftersale.aspx');
 const filter=dom('<input title="售后单号">','https://erp321.com/app/service/aftersale/aftersale_filter.aspx');
 const frame=(d,parent=null)=>({url:d.window.location.href,parent,executeJavaScript:async script=>d.window.eval(script)});
 const main=frame(current),legacy=frame(history,main),search=frame(filter,legacy);
 main.framesInSubtree=[main,legacy,search];
 legacy.framesInSubtree=[legacy,search];
 const reads=[];
 current.window.document.querySelector('button').onclick=()=>{
  reads.push(['current',current.window.document.querySelector('input').value]);
  watch.start(1,requestUrl,'POST','fetch');
  watch.finish(1,false);
 };
 filter.window.document.querySelector('input').onkeydown=event=>{
  if(event.key!=='Enter')return;
  reads.push(['history',event.target.value]);
  watch.start(2,search.url,'POST','xhr');
  watch.finish(2,false);
 };
 const doc=history.window.document,modal=doc.querySelector('section');
 history.window.HTMLElement.prototype.getClientRects=function(){return this.closest('[hidden]')?[]:[{}];};
 doc.querySelector('._jt_row button').onclick=()=>{reads.push(['waybill',waybill]);modal.hidden=false;};
 modal.querySelector('.ant-modal-close').onclick=()=>{modal.hidden=true;};
 const reader=createReader({mainFrame:main},async()=>({state:'authenticated',sourceCompany:base.sourceCompany}),watch);
 try{
  const result=await reader.panel({afterSaleId:sale,kind:'shipping',sourceCompany:base.sourceCompany,waybill});
  assert.deepEqual(reads,[['current',sale],['history',sale],['waybill',waybill]]);
  assert.equal(result.afterSaleId,sale);
  assert.equal(result.internalOrderId,'44110003');
  assert.match(result.fields['发货物流明细'],/已发往目的地/);
 }finally{for(const d of [current,history,filter])d.window.close();}
});
test('first panel read waits for the exact row after a reset and rejects a refresh during the popup read',async()=>{
 const {createReader}=require('../src/after-sales-query.cjs');
 const {createListRequestTracker}=require('../src/request-watch.cjs');
 const watch=createListRequestTracker();
 const url='https://innerapi.scm121.com/api/inner/after-sale/page/list';
 const d=dom('<input placeholder="售后单号"><button>搜索</button><table><thead><tr><th>售后单号</th><th>内部订单号</th></tr></thead><tbody><tr><td>85110002</td><td>44110002</td></tr></tbody></table><div>共1条 50 条/页</div>');
 const cell=d.window.document.querySelector('tbody td');
 let submitted=false,refreshDuringRead=false;
 d.window.document.querySelector('button').onclick=()=>{
  submitted=false;
  watch.start(1,url,'POST','fetch');
  watch.finish(1,false);
  d.window.setTimeout(()=>{
   watch.start(2,url,'POST','fetch');
   cell.textContent='85110001';
   submitted=true;
   watch.finish(2,false);
  },130);
 };
 const frame={url:'https://erp321.com/epaas',parent:null,executeJavaScript:async script=>{
  if(!script.includes('function readAfterSalesPanel'))return d.window.eval(script);
  assert.equal(submitted,true);
  assert.equal(cell.textContent,'85110001');
  if(refreshDuringRead)watch.start(3,url,'POST','fetch');
  return {content:'source detail'};
 }};
 frame.framesInSubtree=[frame];
 const reader=createReader({mainFrame:frame},async()=>({state:'authenticated',sourceCompany:base.sourceCompany}),watch);
 const input={afterSaleId:'85110001',sourceCompany:base.sourceCompany,kind:'logs',forceLookup:true};
 try{
  assert.equal((await reader.panel(input)).fields['售后日志'],'source detail');
  cell.textContent='85110002';
  refreshDuringRead=true;
  await assert.rejects(reader.panel(input),/读取明细期间聚水潭列表已更新/);
 }finally{d.window.close();}
});
test('one desktop continues the same collection range without re-running its first-page search',async()=>{
 const {createReader}=require('../src/after-sales-query.cjs');
 const d=dom(`<button id="search">搜索</button>
   <table><thead><tr><th>售后单号</th><th>内部订单号</th><th>申请时间</th><th>操作</th></tr></thead><tbody></tbody></table>
   <div>共2条 1 条/页</div><div class="ant-pagination-item-active" title="1"></div>
   <button class="ant-pagination-item" title="2">2</button><div class="ant-pagination-next"></div>`);
 const doc=d.window.document,tbody=doc.querySelector('tbody'),active=doc.querySelector('.ant-pagination-item-active');
 const next=doc.querySelector('.ant-pagination-next');
 const render=page=>{
   active.title=String(page);
   next.classList.toggle('ant-pagination-disabled',page===2);
   tbody.innerHTML=`<tr><td>${85110000+page}</td><td>${4400000+page}</td><td>2026-11-04 08:00:00</td><td>${page===1?'有录像':'无录像'}</td></tr>`;
 };
 let searches=0;
 doc.querySelector('#search').onclick=()=>{searches++;render(1);};
 doc.querySelector('button[title="2"]').onclick=()=>render(2);
 render(1);
 const frame={url:'https://erp321.com/epaas',parent:null,executeJavaScript:script=>Promise.resolve(d.window.eval(script))};
 frame.framesInSubtree=[frame];
 const observed=[];
 const reader=createReader({mainFrame:frame},async()=>({state:'authenticated',sourceCompany:base.sourceCompany}),undefined,rows=>observed.push(...rows));
 const query={...base,sourceColumns:true,from:'2026-11-04T00:00:00Z',until:'2026-11-04T01:00:00Z'};
 await assert.rejects(reader.query(query,true,()=>{throw new Error('前台正在查询');}),/前台正在查询/);
 assert.equal(searches,0);
 const first=await reader.query(query,true);
 const second=await reader.query({...query,page:2},true);
 assert.equal(first.records[0].afterSaleId,'85110001');
 assert.equal(second.records[0].afterSaleId,'85110002');
 assert.deepEqual(observed.map(row=>row.recordingStatus),['available','unavailable']);
 assert.equal(Object.hasOwn(first.records[0],'recordingStatus'),false);
 assert.equal(second.hasNext,false);
 assert.equal(searches,1);
 d.window.close();
});
test('an archive notice is not a query failure; actual error toasts are failures and credentials are scrubbed',()=>{
 const d=dom('<div class="ant-alert-error">订单已归档至2025-10-10，请在历史售后单查看</div>');
 assert.equal(d.window.eval(`(${domQuery.toString()})('state',{})`).error,null);
 const error=d.window.document.createElement('div');error.className='ant-message-error';error.textContent='请求失败 token=never-log https://erp321.com/?token=never-log';d.window.document.body.append(error);
 const result=d.window.eval(`(${domQuery.toString()})('state',{})`);assert.match(result.error,/请求失败/);assert.equal(result.error.includes('never-log'),false);
});

test('极速版仅将完整成功批次内缺席的售后单标为没视频',async()=>{
 const {createReader}=require('../src/after-sales-query.cjs');
 const d=dom(`<button id="search">搜索</button>
  <table><thead><tr><th>售后单号</th><th>内部订单号</th></tr></thead><tbody>
   <tr><td>85110001</td><td>4400001</td></tr>
   <tr><td>85110002</td><td>4400002</td></tr>
   <tr><td>85110003</td><td>4400003</td></tr>
   <tr><td>85110004</td><td>4400004</td></tr>
   <tr><td>85110005</td><td>4400005</td></tr>
   <tr><td>85110006</td><td>4400006</td></tr>
  </tbody></table><div>共6条</div>`);
 const {window}=d;
 const endpoint='https://sc.scm121.com/api/company/after-sale/ipc/has-video';
 const fetch=async(url,{body})=>{
  const [id]=JSON.parse(body);
  return {ok:true,url,clone:()=>({json:async()=>({
   success:id!=='85110005',...(id==='85110001'||id==='85110006'?{}:{hasNext:id==='85110004'}),data:id==='85110001'?[85110001]:[],
  })})};
 };
 window.fetch=fetch;
 window.document.querySelector('#search').onclick=()=>{
  const request=(url,...ids)=>window.fetch(url,{method:'POST',body:JSON.stringify(ids)});
  void request(endpoint,'85110001','85110002');
  void request(endpoint.replace('sc.scm121.com','example.com'),'85110003');
  void request(endpoint,'85110004');
  void request(endpoint,'85110005');
  void request(endpoint,'85110006');
 };
 const frame={url:'https://www.erp321.com/afterSales',parent:null,executeJavaScript:async script=>window.eval(script)};
 frame.framesInSubtree=[frame];
 const observed=[];
 const reader=createReader({mainFrame:frame},async()=>({state:'authenticated',sourceCompany:base.sourceCompany}),undefined,
  rows=>observed.push(...rows));
 try{
  const result=await reader.query({...base,sourceColumns:true});
  assert.deepEqual(observed.map(row=>row.recordingStatus),['available','unavailable',undefined,undefined,undefined,'unavailable']);
  assert.ok(result.records.every(row=>!Object.hasOwn(row,'recordingStatus')));
  assert.equal(window.fetch,fetch);
 }finally{window.close();}
});


test('视频响应按最新请求取证，旧成功不能覆盖新批次或失败',async()=>{
 const {expressRecordingResponse}=require('../src/jushuitan-recording-response.cjs');
 const d=dom('', 'https://sc.scm121.com/afterSales');
 const url='https://sc.scm121.com/api/company/after-sale/ipc/has-video';
 const pending=[];
 d.window.fetch=()=>new Promise(resolve=>pending.push(resolve));
 const execute=(command,ids=[])=>d.window.eval(`(${expressRecordingResponse.toString()})(${JSON.stringify(command)},${JSON.stringify(ids)})`);
 const respond=async(index,body)=>{pending[index]({ok:true,url,clone:()=>({json:async()=>body})});await new Promise(resolve=>setTimeout(resolve,0));};
 try{
  await execute('start');
  const request=body=>d.window.fetch(url,{method:'POST',body:JSON.stringify(body)});
  void request(['85110001']);void request(['85110001']);
  await respond(1,{success:true,hasNext:false,data:[]});
  await respond(0,{success:true,hasNext:false,data:[85110001]});
  assert.equal(JSON.stringify(await execute('read',['85110001'])),JSON.stringify([['85110001','unavailable']]));
  void request(['85110001']);await respond(2,{success:false,data:[]});
  assert.equal(JSON.stringify(await execute('read',['85110001'])),'[]');
  void request({unknown:'85110002'});await respond(3,{success:true,hasNext:false,data:[85110002]});
  assert.equal(JSON.stringify(await execute('read',['85110002'])),'[]');
 }finally{await execute('stop');d.window.close();}
});

test('切换查询取消正在等待的旧任务并跳过中间排队任务',async()=>{
 const {createReader}=require('../src/after-sales-query.cjs');
 const d=dom('<button id="search">搜索</button><table><thead><tr><th>售后单号</th><th>内部订单号</th></tr></thead><tbody><tr><td>85110001</td><td>4400001</td></tr></tbody></table><div>共1条</div>');
 const frame={url:'https://www.erp321.com/afterSales',parent:null,executeJavaScript:async script=>d.window.eval(script)};frame.framesInSubtree=[frame];
 let release,started;const entered=new Promise(resolve=>{started=resolve;});const gate=new Promise(resolve=>{release=resolve;});let calls=0,searches=0;
 d.window.document.querySelector('#search').onclick=()=>searches++;
 const reader=createReader({mainFrame:frame},async()=>{if(calls++===0){started();await gate;}return {state:'authenticated',sourceCompany:base.sourceCompany};});
 try{
  const old=reader.query(base);const oldRejected=assert.rejects(old,/查询已切换/);await entered;
  reader.cancelPending();const middle=reader.query(base);const middleRejected=assert.rejects(middle,/查询已切换/);
  reader.cancelPending();const latest=reader.query(base);release();
  await Promise.all([oldRejected,middleRejected]);assert.equal((await latest).records[0].afterSaleId,'85110001');assert.equal(searches,1);
 }finally{d.window.close();}
});


test('成功的无分页视频批次覆盖旧图标，批次中缺席的单号明确为没视频',async()=>{
 const {createReader}=require('../src/after-sales-query.cjs');
 const d=dom(`<button id="search">搜索</button><table><thead><tr><th>售后单号</th><th>内部订单号</th><th>录像状态</th></tr></thead><tbody>
 <tr><td>85110001</td><td>4400001</td><td>无录像</td></tr>
 <tr><td>85110002</td><td>4400002</td><td>有录像</td></tr>
 </tbody></table><div>共2条</div>`);
 const url='https://sc.scm121.com/api/company/after-sale/ipc/has-video';
 d.window.fetch=async()=>({ok:true,url,clone:()=>({json:async()=>({success:true,data:[85110001]})})});
 d.window.document.querySelector('#search').onclick=()=>{void d.window.fetch(url,{method:'POST',body:JSON.stringify([85110001,85110002])});};
 const frame={url:'https://innerorder.scm121.com/afterSales',parent:null,executeJavaScript:async script=>d.window.eval(script)};frame.framesInSubtree=[frame];
 const observed=[];
 const reader=createReader({mainFrame:frame},async()=>({state:'authenticated',sourceCompany:base.sourceCompany}),undefined,rows=>observed.push(...rows));
 try{
  await reader.query({...base,sourceColumns:true});
  assert.deepEqual(observed.map(row=>row.recordingStatus),['available','unavailable']);
 }finally{d.window.close();}
});

test('single lookup opens the express shortcut in the ERP home frame',async()=>{
 const {createReader}=require('../src/after-sales-query.cjs');
 const root=dom('<div>演示公司 [客服]</div>','https://www.erp321.com/epaas');
 const home=dom('<button>售后（极速版）</button><main></main>','https://www.erp321.com/home');
 home.window.document.querySelector('button').onclick=()=>{
  home.window.document.querySelector('main').innerHTML='<input placeholder="售后单号"><button>搜索</button><table><thead><tr><th>售后单号</th><th>内部订单号</th></tr></thead></table><div>共0条</div>';
 };
 const frame={url:root.window.location.href,executeJavaScript:async script=>root.window.eval(script)};
 const child={url:home.window.location.href,parent:frame,executeJavaScript:async script=>home.window.eval(script)};
 frame.framesInSubtree=[frame,child];
 try{
  const reader=createReader({mainFrame:frame},async()=>({state:'authenticated',sourceCompany:base.sourceCompany}));
  const result=await reader.query({...base,value:'851159746'});
  assert.deepEqual(result.records,[]);
  assert.equal(home.window.document.querySelector('input').value,'851159746');
 }finally{root.window.close();home.window.close();}
});

test('foreground lookup dismisses only the subscription reminder in the ERP home frame before opening express sales',async()=>{
 const {createReader}=require('../src/after-sales-query.cjs');
 const shell=dom('<main>ERP</main>','https://www.erp321.com/epaas');
 const home=dom('<button id="entry">售后（极速版）</button><div role="dialog"><h2 class="ant-modal-title">订购到期或即将到期店铺/异常提醒</h2><button aria-label="Close">×</button><button>不再提醒</button></div><main></main>','https://src.erp321.com/erp-web-group/home/#/erp-home');
 const order=[];
 const dialog=home.window.document.querySelector('[role="dialog"]');
 dialog.querySelector('[aria-label]').onclick=()=>{order.push('close');dialog.remove();};
 dialog.querySelector('button:last-child').onclick=()=>order.push('permanent');
 home.window.document.getElementById('entry').onclick=()=>{
  order.push('open');
  child.url='https://innerorder.scm121.com/afterSales';
  home.window.document.querySelector('main').innerHTML='<input placeholder="售后单号"><button>搜索</button><table><thead><tr><th>售后单号</th><th>内部订单号</th></tr></thead><tbody><tr><td>99990001</td><td>77770001</td></tr></tbody></table><p>共1条</p>';
 };
 const root={url:shell.window.location.href,executeJavaScript:async js=>shell.window.eval(js)};
 const child={url:home.window.location.href,parent:root,executeJavaScript:async js=>home.window.eval(js)};
 root.framesInSubtree=[root,child];
 try{
  const reader=createReader({mainFrame:root},async()=>({state:'authenticated',sourceCompany:base.sourceCompany}));
  const result=await reader.query({...base,value:'99990001'});
  assert.deepEqual(order,['close','open']);
  assert.equal(result.records[0].internalOrderId,'77770001');
 }finally{shell.window.close();home.window.close();}
});
