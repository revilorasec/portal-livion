// Headless Chrome check using its built-in DevTools protocol; no test dependency.
import fs from 'node:fs';
import path from 'node:path';
import http from 'node:http';
import {spawn} from 'node:child_process';
import assert from 'node:assert/strict';
const root=path.resolve(import.meta.dirname,'..'),output=path.join(root,'.build/finance-ui-verification');
fs.mkdirSync(output,{recursive:true});
const wait=ms=>new Promise(resolve=>setTimeout(resolve,ms));
const server=http.createServer((req,res)=>{
 try{
  const url=new URL(req.url,'http://127.0.0.1'),relative=decodeURIComponent(url.pathname).slice(1)||'despesas-reembolsos-v2.html',file=path.resolve(root,relative);
  if(!file.startsWith(root+path.sep))throw Error('path');
  let content=fs.readFileSync(file);
  if(file.endsWith('.html'))content=Buffer.from(content.toString().replace(/<script src="https:\/\/(?:cdn\.jsdelivr\.net|unpkg\.com)[\s\S]*?<\/script>/g,''));
  res.writeHead(200,{'content-type':({'.html':'text/html','.js':'text/javascript','.mjs':'text/javascript','.css':'text/css','.svg':'image/svg+xml'})[path.extname(file)]||'application/octet-stream'});res.end(content);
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
 const send=(method,params={},sessionId)=>new Promise((resolve,reject)=>{const id=++serial;pending.set(id,{resolve,reject});socket.send(JSON.stringify({id,method,params,sessionId}));setTimeout(()=>{if(pending.has(id)){pending.delete(id);reject(Error('CDP timeout '+method))}},15000).unref()});
 const evaluate=async expression=>{const result=await send('Runtime.evaluate',{expression,awaitPromise:true,returnByValue:true});if(result.exceptionDetails)throw Error(result.exceptionDetails.exception?.description||result.exceptionDetails.text);return result.result.value};
 const until=async expression=>{const end=Date.now()+15000;while(!await evaluate(expression)){if(Date.now()>end)throw Error('Timed out: '+expression+'\n'+errors.join('\n'));await wait(100)}};
 await send('Runtime.enable');await send('Page.enable');
 const syntheticSnapshot = `<!doctype html><html lang="pt-BR"><head><meta name="viewport" content="width=device-width,initial-scale=1"><style>:root{--text:#243747;--secondary:#596b78;--background:#fff;--border:#dfe5e8;color-scheme:light}*{box-sizing:border-box}body{margin:0;font:14px/1.5 'Segoe UI',Arial;padding:16px}.fh-home-toolbar,.fh-filters{display:flex;gap:12px;flex-wrap:wrap}button,input,select{font:inherit;padding:9px;border:1px solid #bac7cf;border-radius:7px}button{cursor:pointer}.pd-full-table{overflow:auto;border:1px solid var(--border);margin-top:12px}.pd-full-table table{width:100%;border-collapse:collapse;min-width:850px}.pd-full-table th,.pd-full-table td{padding:10px;min-width:110px;border-bottom:1px solid var(--border)}label{display:grid;gap:5px}.fixture-tabs{display:flex;gap:8px;overflow:auto;margin:12px 0;max-width:100%}.fixture-tabs button{white-space:nowrap}</style></head><body><nav class="fixture-tabs" aria-label="Áreas financeiras">${['Resumo','Banco e cartões','A receber','A pagar','Transceivers','Estoque contábil','Pendências'].map(x=>'<button data-tab>'+x+'</button>').join('')}</nav><div class="pd-dashboard"><div class="fh-home-toolbar"><h2 id="area">Resumo</h2><button class="pd-action pd-action--report" id="export">Relatório da visão</button></div><p class="pd-footnote">Dados fictícios · diferença parcial, sem apuração de lucro final.</p><div class="fh-filters"><label>Pesquisar<input id="search" type="search" placeholder="Cliente, documento ou projeto"></label><label>Data inicial<input type="date" value="2026-12-01"></label><label>Situação<select><option>Todas</option><option>Pendente</option></select></label></div><div class="pd-full-table"><table aria-label="Títulos fictícios"><caption>Consulta sintética</caption><thead><tr><th><button id="sort">Documento</button></th><th>Cliente</th><th>Projeto</th><th>Valor</th><th>Situação</th></tr></thead><tbody id="rows"></tbody></table></div><p id="detail"></p></div><script>
 const rows=[{doc:'NF-TEST-002',client:'Cliente fictício A',project:'Projeto teste',value:'R$ 123,45'},{doc:'NF-TEST-001',client:'Cliente fictício B',project:'Projeto teste',value:'R$ 50,00'}];let descending=false;function render(){document.getElementById('rows').innerHTML=rows.filter(x=>JSON.stringify(x).toLowerCase().includes(document.getElementById('search').value.toLowerCase())).map(x=>'<tr><td><button class="pd-row-detail" data-doc="'+x.doc+'">'+x.doc+'</button></td><td>'+x.client+'</td><td>'+x.project+'</td><td>'+x.value+'</td><td><span class="fh-status fh-status--review">Pendente de conferência</span></td></tr>').join('');}render();document.getElementById('search').oninput=render;document.getElementById('sort').onclick=()=>{descending=!descending;rows.sort((a,b)=>a.doc.localeCompare(b.doc)*(descending?-1:1));render();};document.addEventListener('click',e=>{if(e.target.dataset.doc)document.getElementById('detail').textContent='Detalhe de '+e.target.dataset.doc;if(e.target.hasAttribute('data-tab'))document.getElementById('area').textContent=e.target.textContent;});document.getElementById('export').onclick=()=>parent.postMessage({type:'LIVION_FINANCE_FILE_DOWNLOAD',requestId:crypto.randomUUID(),filename:'Relatorio_Teste.csv',mime:'text/csv;charset=utf-8',content:'documento;valor\\nNF-TEST-001;50,00'},'*');
 </script></body></html>`;
 const fixtureScript=`(()=>{
 const mode=new URL(location.href).searchParams.get('mode');window.__writes=[];window.__downloads=[];const anchorClick=HTMLAnchorElement.prototype.click;HTMLAnchorElement.prototype.click=function(){if(this.href.includes('/storage/v1/object/sign/finance-accounting-reports/')){__downloads.push({href:this.href,name:this.download});return;}return anchorClick.call(this);};window.__revalidate=null;window.__deny=false;
 const interval=window.setInterval;window.setInterval=(fn,ms)=>{if(ms===60000){window.__revalidate=fn;return 1;}return interval(fn,ms);};
 window.BroadcastChannel=class{addEventListener(name,cb){this.cb=cb}postMessage(data){queueMicrotask(()=>this.cb({data:{type:'PORTAL_TOKEN_RESPONSE',requestId:data.requestId,token:'synthetic-session-only'}}))}};
 const snapshot=${JSON.stringify(syntheticSnapshot)};
 const original=fetch;window.fetch=async(url,opt={})=>{if(!String(url).includes('/functions/v1/'))return original(url,opt);const u=new URL(url),p=u.pathname;const post=opt.method==='POST';if(post)__writes.push({p,body:opt.body});
 if(mode==='denied'||window.__deny)return Response.json({error:'FORBIDDEN'},{status:403});
 if(p.endsWith('/access'))return Response.json({authorized:true,canImport:mode!=='viewer'});
 if(p.endsWith('/snapshot')){const hash=Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(snapshot))),x=>x.toString(16).padStart(2,'0')).join('');return new Response(snapshot,{headers:{'x-snapshot-sha256':mode==='hash'?'0'.repeat(64):hash,'x-snapshot-date':'2026-12-11'}});}
 if(p.endsWith('/snapshots'))return Response.json({ok:true});
 if(p.endsWith('/status'))return Response.json({sender:'teste@example.invalid',recipients:['destino@example.invalid'],schedule:'Teste sem envio real',mailConfigured:true,history:[{month:'2026-11',mode:'download',status:'generated',created_at:'2026-12-11T12:00:00Z'},{month:'2026-10',mode:'manual',status:'failed',created_at:'2026-12-10T12:00:00Z'}]});
 if(p.endsWith('/download'))return Response.json({downloadUrl:'https://kvfjjtkwxxbvzlicwnrz.supabase.co/storage/v1/object/sign/finance-accounting-reports/fixture.xlsx?token=synthetic',fileName:'teste.xlsx'});
 if(p.endsWith('/send'))return Response.json({status:'accepted',message:'Envio simulado aceito'});
 throw Error('Unexpected API '+p);
 };
 })();`;
 await send('Page.addScriptToEvaluateOnNewDocument',{source:fixtureScript});
 const screenshot=async name=>{const result=await send('Page.captureScreenshot',{format:'png',captureBeyondViewport:false});fs.writeFileSync(path.join(output,name+'.png'),Buffer.from(result.data,'base64'))};
 await send('Emulation.setDeviceMetricsOverride',{width:1440,height:1000,deviceScaleFactor:1,mobile:false});
 await send('Page.navigate',{url:origin+'/painel-financeiro/index.html'});
 await until(`document.getElementById('dashboard')&&!document.getElementById('dashboard').hidden`);
 // Sandbox has an opaque origin. Use CDP contexts rather than relaxing its isolation.
 const frameContexts=new Map();socket.addEventListener('message',event=>{const m=JSON.parse(event.data);if(m.method==='Runtime.executionContextCreated')frameContexts.set(m.params.context.id,m.params.context);if(m.method==='Runtime.executionContextDestroyed')frameContexts.delete(m.params.executionContextId);});
 await send('Runtime.disable');await send('Runtime.enable');
 let frameSession;const frameEval=async expression=>{if(!frameSession){const targets=await send('Target.getTargets');const target=targets.targetInfos.find(x=>x.type==='iframe');assert.ok(target,'isolated iframe target');frameSession=(await send('Target.attachToTarget',{targetId:target.targetId,flatten:true})).sessionId;await send('Runtime.enable',{},frameSession);}const r=await send('Runtime.evaluate',{expression,awaitPromise:true,returnByValue:true},frameSession);if(r.exceptionDetails)throw Error(r.exceptionDetails.exception?.description||r.exceptionDetails.text);return r.result.value;};
 await wait(300);assert.equal(await frameEval(`document.querySelectorAll('.finance-cards tbody tr').length`),2);
 assert.ok(await evaluate(`!document.getElementById('dashboard').sandbox.contains('allow-same-origin')`));
 for(const width of [1440,768,390,320]){
  await send('Emulation.setDeviceMetricsOverride',{width,height:900,deviceScaleFactor:1,mobile:width<760});await wait(100);
  assert.ok(await evaluate(`document.documentElement.scrollWidth<=innerWidth`),'wrapper overflow '+width);
  for(const area of ['Resumo','Banco e cartões','A receber','A pagar','Transceivers','Estoque contábil','Pendências']){
   await frameEval(`Array.from(document.querySelectorAll('[data-tab]')).find(b=>b.textContent===${JSON.stringify(area)}).click()`);
   assert.ok(await frameEval(`document.documentElement.scrollWidth<=innerWidth`),'snapshot overflow '+width+' '+area);
  }
  if(width===390||width===1440)await screenshot(width+'-panel');
  await evaluate(`document.getElementById('reportButton').click()`);await wait(120);
  assert.ok(await evaluate(`document.documentElement.scrollWidth<=innerWidth`),'accounting overflow '+width);
  if(width===390||width===1440)await screenshot(width+'-reports');
  await evaluate(`document.querySelector('[data-close]').click()`);
 }
 await frameEval(`document.getElementById('search').value='NF-TEST-001';document.getElementById('search').dispatchEvent(new Event('input',{bubbles:true}))`);await wait(100);
 assert.equal(await frameEval(`document.querySelectorAll('.finance-cards tbody tr').length`),1);
 await frameEval(`document.querySelector('.pd-row-detail').click()`);assert.ok((await frameEval(`document.getElementById('detail').textContent`)).includes('NF-TEST-001'));
 await frameEval(`document.getElementById('search').value='';document.getElementById('search').dispatchEvent(new Event('input',{bubbles:true}));document.querySelector('.finance-mobile-sort select').value='0';document.querySelector('.finance-mobile-sort select').dispatchEvent(new Event('change',{bubbles:true}))`);await wait(100);
 assert.equal(await frameEval(`document.querySelector('.finance-cards tbody tr').textContent.includes('NF-TEST-002')`),true);
 await frameEval(`document.getElementById('export').click()`);await until(`!document.getElementById('exportDownload').hidden`);assert.equal(await evaluate(`document.getElementById('exportDownload').download`),'Relatorio_Teste.csv');
 await evaluate(`document.getElementById('reportButton').click()`);await wait(100);
 await evaluate(`document.querySelector('[data-search]').value='Falhou';document.querySelector('[data-search]').dispatchEvent(new Event('input',{bubbles:true}))`);assert.equal(await evaluate(`document.querySelectorAll('[data-history] p:not([hidden])').length`),1);
 await evaluate(`document.querySelector('[data-year]').value='2199';document.querySelector('[data-download]').click()`);await wait(80);assert.equal(await evaluate(`__writes.length`),0);
 await evaluate(`document.querySelector('[data-year]').value='2026';document.querySelector('[data-month]').value='11';document.querySelector('[data-download]').click()`);await wait(180);assert.ok(await evaluate(`__writes.some(x=>x.p.endsWith('/download')&&JSON.parse(x.body).month==='2026-11')`));
 await evaluate(`document.querySelector('[data-send]').click()`);await wait(180);assert.ok(await evaluate(`__writes.some(x=>x.p.endsWith('/send'))`));
 await evaluate(`document.querySelector('[data-close]').click();document.getElementById('importer').open=true;const d=new DataTransfer();d.items.add(new File(['<!doctype html><p>Synthetic</p>'],'teste.html',{type:'text/html'}));document.getElementById('file').files=d.files;document.getElementById('file').dispatchEvent(new Event('change'))`);assert.ok(await evaluate(`!document.getElementById('fileSelection').hidden`));await screenshot('mobile-import');
 await evaluate(`document.getElementById('clearFile').click()`);assert.equal(await evaluate(`document.getElementById('file').files.length`),0);
 await evaluate(`__deny=true;__revalidate()`);await until(`document.getElementById('dashboard').hidden`);assert.equal(await evaluate(`document.getElementById('dashboard').hasAttribute('srcdoc')`),false);assert.ok(await evaluate(`document.getElementById('reportButton').hidden`));
 for(const mode of ['viewer','denied','hash']){
  await send('Page.navigate',{url:origin+'/painel-financeiro/index.html?mode='+mode});await wait(500);
  if(mode==='viewer'){await until(`document.getElementById('dashboard')&&!document.getElementById('dashboard').hidden`);assert.ok(await evaluate(`document.getElementById('importer').hidden&&document.getElementById('reportButton').hidden`));}
  else{assert.ok(await evaluate(`document.getElementById('dashboard').hidden&&!document.getElementById('dashboard').hasAttribute('srcdoc')`));}
 }
 assert.deepEqual(errors,[]);
 console.log('PASS: synthetic snapshot/API only; 4 widths, 7 areas; search, sort, detail, CSV bridge, report history/download/send payload, file/remove, viewer/denial/hash/revocation. No live writes. Screenshots: '+output);

}finally{if(socket)socket.close();chrome.kill();await new Promise(resolve=>server.close(resolve))}
