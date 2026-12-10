// Headless Chrome check using its built-in DevTools protocol; no test dependency.
import fs from 'node:fs';
import path from 'node:path';
import http from 'node:http';
import {spawn} from 'node:child_process';
import assert from 'node:assert/strict';
const root=path.resolve(import.meta.dirname,'..'),output=path.join(root,'.build/expense-overview-verification');
fs.mkdirSync(output,{recursive:true});
const wait=ms=>new Promise(resolve=>setTimeout(resolve,ms));
const row=(id,person,status,amount,reimbursable=true,extra={})=>({expense_id:id,paid_by_user_id:person,company_key:'LIVION',status,requested_amount:amount,reimbursable,incurred_at:'2026-12-08T12:00:00Z',description:'Compra '+id,modification_state:'NONE',attachments:[],...extra});
const rows=[row('a',2,'AGUARDANDO_REEMBOLSO',23.7,true,{approved_amount:23.7,pending_amount:23.7}),row('b',1,'REGISTRADA',100,false),row('c',1,'ENVIADA_PARA_APROVACAO',50),row('d',1,'REEMBOLSADA',70,true,{incurred_at:'2026-11-01T12:00:00Z',reimbursed_amount:70,pending_amount:0}),row('e',1,'RECUSADA',30),row('f',1,'RASCUNHO',10),row('g',1,'CANCELADA',20),row('h',1,'PARCIALMENTE_REEMBOLSADA',100,true,{approved_amount:100,reimbursed_amount:60,pending_amount:40})];
const payments=[{reimbursement_id:'p1',payee_user_id:1,company_key:'LIVION',paid_at:'2026-12-08T12:00:00Z',payment_amount:70,items:[{expense_id:'d',amount:70}],attachments:[{url:'https://example.invalid/proof.pdf',original_name:'pix.pdf'}]},{reimbursement_id:'p2',payee_user_id:1,company_key:'LIVION',paid_at:'2026-12-08T12:00:00Z',payment_amount:60,items:[{expense_id:'h',amount:60}],attachments:[]}];
const users=[{id:1,name:'Ana',email:'ana@example.test',profile:'SOCIO'},{id:2,name:'Bruno',email:'bruno@example.test',profile:'SOCIO'}];
const server=http.createServer((req,res)=>{
 try{
  const url=new URL(req.url,'http://127.0.0.1'),relative=decodeURIComponent(url.pathname).slice(1)||'despesas-reembolsos-v2.html',file=path.resolve(root,relative);
  if(!file.startsWith(root+path.sep))throw Error('path');
  let content=fs.readFileSync(file);
  if(file.endsWith('.html'))content=Buffer.from(content.toString().replace(/<script src="https:\/\/(?:cdn\.jsdelivr\.net|unpkg\.com)[\s\S]*?<\/script>/g,''));
  res.writeHead(200,{'content-type':({'.html':'text/html','.js':'text/javascript','.css':'text/css','.svg':'image/svg+xml'})[path.extname(file)]||'application/octet-stream'});res.end(content);
 }catch{res.writeHead(404);res.end('Not found')}
});
await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
const origin='http://127.0.0.1:'+server.address().port;
const chrome=spawn(process.env.CHROME_EXE||'C:/Program Files/Google/Chrome/Application/chrome.exe',['--headless=new','--disable-gpu','--no-first-run','--no-default-browser-check','--disable-background-networking','--disable-extensions','--remote-debugging-port=0','--user-data-dir='+path.join(output,'chrome-profile'),'about:blank'],{windowsHide:true,stdio:['ignore','ignore','pipe']});
let stderr='';chrome.stderr.on('data',chunk=>stderr+=chunk.toString());
let socket;
try{
 const deadline=Date.now()+20000;while(!/DevTools listening on (ws:\/\/[^\s]+)/.test(stderr)){if(Date.now()>deadline)throw Error('Chrome did not start: '+stderr.slice(-800));await wait(100)}
 const debug=new URL(/DevTools listening on (ws:\/\/[^\s]+)/.exec(stderr)[1]);
 const target=await (await fetch('http://127.0.0.1:'+debug.port+'/json/new?about:blank',{method:'PUT'})).json();
 socket=new WebSocket(target.webSocketDebuggerUrl);await new Promise((resolve,reject)=>{socket.onopen=resolve;socket.onerror=reject});
 let serial=0;const pending=new Map(),errors=[];
 socket.onmessage=event=>{const m=JSON.parse(event.data);if(m.id){const p=pending.get(m.id);if(p){pending.delete(m.id);m.error?p.reject(Error(JSON.stringify(m.error))):p.resolve(m.result)}}else if(m.method==='Runtime.exceptionThrown')errors.push(m.params.exceptionDetails.exception?.description||m.params.exceptionDetails.text)};
 const send=(method,params={})=>new Promise((resolve,reject)=>{const id=++serial;pending.set(id,{resolve,reject});socket.send(JSON.stringify({id,method,params}));setTimeout(()=>{if(pending.has(id)){pending.delete(id);reject(Error('CDP timeout '+method))}},15000).unref()});
 const evaluate=async expression=>{const result=await send('Runtime.evaluate',{expression,awaitPromise:true,returnByValue:true});if(result.exceptionDetails)throw Error(result.exceptionDetails.exception?.description||result.exceptionDetails.text);return result.result.value};
 const until=async expression=>{const end=Date.now()+15000;while(!await evaluate(expression)){if(Date.now()>end)throw Error('Timed out: '+expression+'\n'+errors.join('\n'));await wait(100)}};
 await send('Runtime.enable');await send('Page.enable');
 const fixtureScript=`(()=>{
 const RealDate=Date;window.Date=class extends RealDate{constructor(...args){super(...(args.length?args:['2026-12-08T12:00:00Z']))}static now(){return new RealDate('2026-12-08T12:00:00Z').getTime()}};
 sessionStorage.setItem('portal_expenses_token','fixture-token');window.__testExports=[];window.__testDialogs=[];window.alert=m=>window.__testDialogs.push(m);window.confirm=()=>false;
 window.XLSX={utils:{book_new:()=>({sheets:[]}),json_to_sheet:rows=>({rows}),book_append_sheet:(wb,sheet,name)=>wb.sheets.push({sheet,name})},writeFile:(wb,name)=>window.__testExports.push({wb,name})};
 window.ZXingBrowser={BrowserQRCodeReader:class{}};
 const rows=${JSON.stringify(rows)},payments=${JSON.stringify(payments)},users=${JSON.stringify(users)};
 const original=window.fetch;window.fetch=async(url,options={})=>{
  if(!String(url).includes('/functions/v1/'))return original(url,options);
  const u=new URL(url),p=u.pathname,admin=new URL(location.href).searchParams.get('profile')==='admin';
  const permissions={create:true,approve:admin,reimburse:admin,export:true,events:admin,admin,view:true,deleteAny:admin};
  const companies=[{key:'LIVION',name:'Livion'}],common={user:{...users[0],profile:admin?'ADMINISTRADOR':'SOCIO',administrator:admin},permissions,companies,categories:[],costCenters:[],projects:[],paymentMethods:[],users};
  if(p.endsWith('/bootstrap'))return Response.json(common);
  if(p.endsWith('/eligible-users'))return Response.json({users});
  if(p.endsWith('/events'))return Response.json({events:[{event_id:'event1',company_key:'LIVION',name:'Evento existente',start_date:'2026-12-01'}]});
  if(p.endsWith('/expenses'))return Response.json({expenses:admin?rows:rows.filter(x=>x.paid_by_user_id===1)});
  if(p.endsWith('/reimbursements'))return Response.json({reimbursements:payments});
  if(p.endsWith('/agenda'))return Response.json({agenda:[]});
  if(p.endsWith('/cards'))return Response.json({cards:[{card_id:'card1',card_type:'PESSOAL',owner_user_id:1,nickname:'Meu cartão',last4:'1234',can_manage:true}],banks:[],accounts:[]});
  if(p.endsWith('/people'))return Response.json({people:users.map(({id,name})=>({id,name}))});
  if(p.endsWith('/audit'))return Response.json({audit:[]});
  throw Error('Unexpected API call '+p);
 };
})();`;
 await send('Page.addScriptToEvaluateOnNewDocument',{source:fixtureScript});
 const screenshot=async name=>{const result=await send('Page.captureScreenshot',{format:'png',captureBeyondViewport:false});fs.writeFileSync(path.join(output,name+'.png'),Buffer.from(result.data,'base64'))};
 await send('Emulation.setDeviceMetricsOverride',{width:1440,height:1000,deviceScaleFactor:1,mobile:false});
 await send('Page.navigate',{url:origin+'/despesas-reembolsos-v2.html?profile=admin'});await until(`document.getElementById('app')&&!document.getElementById('app').classList.contains('hidden')`);
 assert.equal(await evaluate(`document.getElementById('periodFrom').value`),'2026-12-01');
 assert.equal(await evaluate(`document.querySelectorAll('#nav button').length`),3);
 await evaluate(`document.getElementById('allHistory').click()`);assert.equal(await evaluate(`document.getElementById('periodFrom').value`),'2026-11-01');
 await evaluate(`document.getElementById('currentMonth').click();focusRecordedReimbursement('2026-11-05T12:00:00Z')`);assert.equal(await evaluate(`document.getElementById('periodFrom').value`),'2026-11-01');await evaluate(`document.getElementById('currentMonth').click()`);
 for(const [id,value] of [['metricTotal','303,70'],['metricReimbursable','203,70'],['metricApproval','50,00'],['metricAwaiting','63,70'],['metricPaid','130,00']])assert.ok((await evaluate(`document.getElementById('${id}').textContent`)).includes(value),id);
 await screenshot('admin-dashboard-desktop');
 await evaluate(`showView('people');document.querySelector('[data-open-person="2"]').click()`);assert.equal(await evaluate(`document.getElementById('personTitle').textContent`),'Bruno');
 await evaluate(`document.getElementById('personApproved').click()`);assert.ok((await evaluate(`document.getElementById('modalBody').textContent`)).includes('23,70'));
 await evaluate(`hideModal();document.getElementById('personPay').click()`);assert.equal(await evaluate(`document.getElementById('rPerson').value`),'2');assert.equal(await evaluate(`document.querySelectorAll('[data-ri]:checked').length`),1);await evaluate('hideModal()');
 await evaluate(`showView('catalogs');document.querySelector('[data-cat-tab="cards"]').click()`);assert.ok((await evaluate(`document.getElementById('catalogGrid').textContent`)).includes('Meu cartão'));
 await evaluate(`document.getElementById('catalogEvents').click()`);assert.ok((await evaluate(`document.getElementById('eventList').textContent`)).includes('Evento existente'));
 await evaluate(`showView('new')`);assert.ok(await evaluate(`document.getElementById('new').classList.contains('active')`));assert.equal(await evaluate(`document.getElementById('ePaidBy').value`),'1');
 await send('Page.navigate',{url:origin+'/despesas-reembolsos-v2.html?profile=member'});await until(`document.getElementById('app')&&!document.getElementById('app').classList.contains('hidden')`);
 assert.ok((await evaluate(`document.getElementById('metricTotal').textContent`)).includes('280,00'));
 await evaluate(`showView('people')`);assert.equal(await evaluate(`document.querySelector('#peopleGrid .person-card').dataset.openPerson`),'1');assert.equal(await evaluate(`document.querySelectorAll('#peopleGrid .locked').length`),1);
 assert.equal(await evaluate(`document.querySelector('#peopleGrid .locked').textContent.trim()`),'▣Bruno');assert.equal(await evaluate(`document.querySelector('#peopleGrid .locked').disabled`),true);
 await screenshot('member-people-desktop');
 await evaluate(`document.querySelector('[data-open-person="1"]').click();document.getElementById('personKind').value='nonreimbursable';document.getElementById('personKind').dispatchEvent(new Event('change'))`);
 assert.equal(await evaluate(`document.querySelectorAll('#personTableBody [data-person-expense]').length`),1);
 await evaluate(`document.getElementById('personXlsx').click()`);assert.equal(await evaluate(`__testExports[0].wb.sheets[0].sheet.rows.length`),1);
 assert.ok(await evaluate(`__testExports[0].wb.sheets[0].sheet.rows.every(r=>r.Pessoa==='Ana')`));
 await evaluate(`const before=__testExports.length;selectedExpensePerson='2';exportExpensePerson(false);if(__testExports.length!==before)throw Error('Third party export was not denied');selectedExpensePerson='1'`);
 await evaluate(`location.hash='pessoa=2'`);await until(`selectedExpensePerson===null`);assert.ok((await evaluate(`__testDialogs.length`))===0);
 await evaluate(`document.querySelector('[data-open-person="1"]').click();document.getElementById('flash').classList.add('hidden')`);
 await send('Emulation.setDeviceMetricsOverride',{width:390,height:844,deviceScaleFactor:1,mobile:true});
 assert.ok(await evaluate(`document.documentElement.scrollWidth<=window.innerWidth`),'mobile viewport overflow');await screenshot('member-person-mobile');
 await evaluate(`showView('home')`);await screenshot('member-dashboard-mobile');
 assert.ok(await evaluate(`document.documentElement.scrollWidth<=window.innerWidth`),'mobile dashboard overflow');
 await evaluate(`expenses=[];reimbursements=[];showView('people');selectedExpensePerson=null;renderExpensePeople()`);assert.ok((await evaluate(`document.querySelector('[data-open-person="1"]').textContent`)).includes('Sem despesas'));
 assert.deepEqual(errors,[]);
 console.log('PASS: admin and member Dashboard totals; cards and direct URL/export denial; catalogs, events, launch and payment form; desktop 1440px and mobile 390px.');
 console.log('Screenshots: '+output);
}finally{if(socket)socket.close();chrome.kill();await new Promise(resolve=>server.close(resolve))}
