// Headless Chrome check using its built-in DevTools protocol; no test dependency.
import fs from 'node:fs';
import path from 'node:path';
import http from 'node:http';
import {spawn} from 'node:child_process';
import assert from 'node:assert/strict';
const root=path.resolve(import.meta.dirname,'..'),output=path.join(root,'.build/estoque-ui-verification');
fs.mkdirSync(output,{recursive:true});
const wait=ms=>new Promise(resolve=>setTimeout(resolve,ms));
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
 sessionStorage.setItem('portal_inventory_token','fixture-only');window.__writes=[];window.__alerts=[];window.alert=m=>__alerts.push(m);window.confirm=()=>false;
 window.BroadcastChannel=class{postMessage(data){queueMicrotask(()=>this.onmessage?.({data:{type:'PORTAL_TOKEN_RESPONSE',requestId:data.requestId,token:'fixture-only'}}))}close(){}};
 const stock=Array.from({length:12},(_,i)=>({product_id:'P'+i,pn:'PN-TEST-'+i,description:'Componente fictício '+i,unit:'UNIDADE',balance:20,min_stock:2,status:'ATIVO',stock_status:'OK',item_type:'Componente'}));
 const fixture={stock,recent:[{movement_id:'M1',product_id:'P1',movement_type:'SAIDA',quantity:2,occurred_at:'2026-12-11T12:00:00Z',requester_id:'R1'}],requesters:[{requester_id:'R1',name:'Solicitante fictício',status:'ATIVO'}],suppliers:[{supplier_id:'S1',name:'Fornecedor fictício',status:'ATIVO'}],parts:[],catalog:[{option_id:'C1',option_type:'PURPOSE',value:'Consumo interno',active:true}],monthly:[],consumption:[],dashboard:{active_products:12,total_units:240},registry_merges:[],portal_users:[],permissions:{product:true,entry:true,exit:true,adjust:true,viewValues:true,export:true,supplier:true,requester:true},user:{name:'Teste',email:'test@example.invalid',profile:'ADMINISTRADOR',administrator:true}};
 const original=fetch;window.fetch=async(url,opt={})=>{if(!String(url).includes('/functions/v1/'))return original(url,opt);const p=new URL(url).pathname;
 if(opt.method&&opt.method!=='GET'){__writes.push({p,body:opt.body});return Response.json({ok:true,id:'TEST',product_id:'P0'});}
 return Response.json(p.endsWith('/bootstrap')?fixture:p.includes('packaging')?{configurations:[]}:p.endsWith('/invoices')?{invoices:[]}:{files:[],requests:[],contacts:[]});};
 })();`;
 await send('Page.addScriptToEvaluateOnNewDocument',{source:fixtureScript});
 const screenshot=async name=>{const result=await send('Page.captureScreenshot',{format:'png',captureBeyondViewport:false});fs.writeFileSync(path.join(output,name+'.png'),Buffer.from(result.data,'base64'))};
 await send('Emulation.setDeviceMetricsOverride',{width:1440,height:1000,deviceScaleFactor:1,mobile:false});
 await send('Page.navigate',{url:origin+'/estoque.html'});
 await until(`document.querySelector('#stockBody tr[data-row-product]')&&typeof openProduct==='function'&&document.querySelector('.mobile-menu')`);
 await wait(600);await screenshot('desktop-home');
 const actionColors=()=>evaluate(`(()=>{const style=getComputedStyle(document.querySelector('#quickProduct'));return [style.backgroundColor,style.color]})()`);
 assert.deepEqual(await actionColors(),['rgb(234, 240, 246)','rgb(52, 83, 116)']);
 await evaluate(`document.querySelector('[data-livion-toggle]').click()`);await wait(350);
 assert.deepEqual(await actionColors(),['rgb(36, 61, 89)','rgb(214, 233, 255)']);
 await evaluate(`document.querySelector('[data-livion-toggle]').click()`);await wait(350);
 for(const width of [1440,768,390,320]){
  await send('Emulation.setDeviceMetricsOverride',{width,height:900,deviceScaleFactor:1,mobile:width<760});
  for(const view of ['home','stock','movements','invoices','reports','deleteRequests','cadastros']){
   await evaluate(`document.querySelector('.nav button[data-v="${view}"]').click()`);await wait(160);
   if(!await evaluate(`document.documentElement.scrollWidth<=innerWidth`))console.log(await evaluate(`Array.from(document.querySelectorAll('body *')).filter(x=>x.getBoundingClientRect().right>innerWidth+1).slice(-20).map(x=>[x.outerHTML.slice(0,350),x.parentElement.outerHTML.slice(0,700),Math.round(x.getBoundingClientRect().left)])`));
   assert.ok(await evaluate(`document.documentElement.scrollWidth<=innerWidth`),'overflow '+width+' '+view);
   if(width===390||width===1440)await screenshot(width+'-'+view);
  }
 }
 await evaluate(`document.querySelector('.nav button[data-v="stock"]').click();document.getElementById('stockSearch').value='PN-TEST-11';document.getElementById('stockSearch').dispatchEvent(new Event('input',{bubbles:true}))`);
 await wait(250);assert.equal(await evaluate(`document.querySelectorAll('#stockBody tr[data-row-product]').length`),1);
 await evaluate(`document.getElementById('stockSearch').value='';document.getElementById('stockSearch').dispatchEvent(new Event('input',{bubbles:true}));openProduct(D.stock[0])`);await wait(500);
 assert.ok(await evaluate(`document.querySelector('[data-photo-clear]')`));
 await evaluate(`(()=>{const input=document.querySelector('.product-photo-native-input'),d=new DataTransfer();d.items.add(new File(['fake'],'preview.png',{type:'image/png'}));input.files=d.files;input.dispatchEvent(new Event('change',{bubbles:true}));})()`);
 assert.ok(await evaluate(`!document.getElementById('productPhotoPreview1').classList.contains('hidden')`));
 await evaluate(`document.querySelector('[data-photo-clear]').click()`);
 assert.equal(await evaluate(`document.querySelector('.product-photo-native-input').files.length`),0);
 assert.ok(await evaluate(`document.getElementById('productPhotoPreview1').classList.contains('hidden')`));await screenshot('mobile-product');assert.ok(await evaluate(`$('modalBody').scrollWidth<=$('modalBody').clientWidth`),'no horizontal scroll inside product');
 await evaluate(`closeModal();manualEntry()`);await wait(250);await screenshot('mobile-entry');
 await evaluate(`document.getElementById('fProduct').value='P1';document.getElementById('fQty').value='3';document.getElementById('fParty').value='S1';document.getElementById('fTotal').value='30';document.getElementById('modalSave').click()`);await wait(350);
 assert.ok(await evaluate(`__writes.some(x=>x.p.endsWith('/movement')&&JSON.parse(x.body).movement_type==='ENTRADA'&&JSON.parse(x.body).quantity===3)`));
 await evaluate(`manualExit()`);await wait(300);await screenshot('mobile-exit');
 assert.ok(await evaluate(`document.documentElement.scrollWidth<=innerWidth`));
 await evaluate(`document.getElementById('fProduct').value='P1';document.getElementById('fQty').value='2';document.getElementById('fParty').value='R1';document.getElementById('fPurpose').value='CONSUMO_INTERNO';document.getElementById('modalSave').click()`);await wait(350);
 assert.ok(await evaluate(`__writes.some(x=>x.p.endsWith('/movement')&&JSON.parse(x.body).movement_type==='SAIDA'&&JSON.parse(x.body).quantity===2)`));
 await evaluate(`closeModal();manualEntry()`);await wait(200);
 await evaluate(`(()=>{const input=document.getElementById('manualDanfe'),d=new DataTransfer();d.items.add(new File(['fixture'],'danfe.png',{type:'image/png'}));input.files=d.files;input.dispatchEvent(new Event('change',{bubbles:true}));})()`);await wait(150);
 assert.ok(await evaluate(`document.querySelector('.file-picker img:not([hidden])')!==null`));
 await evaluate(`Array.from(document.querySelectorAll('.file-picker button')).find(x=>x.textContent==='Remover seleção').click()`);
 assert.equal(await evaluate(`document.getElementById('manualDanfe').files.length`),0);
 for(const action of [`person('supplier',{})`,`person('requester',{})`,`xmlEntry()`]){await evaluate(`closeModal();`+action);await wait(150);assert.ok(await evaluate(`document.documentElement.scrollWidth<=innerWidth && $('modalBody').scrollWidth<=$('modalBody').clientWidth`),'form '+action);}
 await evaluate(`closeModal();document.querySelector('.mobile-menu').click()`);assert.equal(await evaluate(`document.querySelector('.mobile-menu').getAttribute('aria-expanded')`),'true');
 await evaluate(`document.querySelector('.nav button[data-v="stock"]').click()`);assert.equal(await evaluate(`document.querySelector('.mobile-menu').getAttribute('aria-expanded')`),'false');
 await evaluate(`D.permissions={};render()`);assert.ok(await evaluate(`$('quickEntry').disabled && $('quickExit').disabled && $('newProduct').disabled && $('exportAccounting').disabled`));
 assert.deepEqual(errors,[]);
 console.log('PASS: simulated API; 7 views at 1440/768/390/320; search; photo preview/remove; entry/exit payloads; no live writes. Screenshots: '+output);

}finally{if(socket)socket.close();chrome.kill();await new Promise(resolve=>server.close(resolve))}
