// Run with Playwright and LIVION_BROWSER. Intercept every request, including auth and audit.
const assert=require('node:assert/strict');
const {chromium}=require('playwright');
const path=require('node:path');
const fs=require('node:fs');
const root=path.resolve(__dirname,'..');
const site='https://portal.livionsolutions.com.br';
const apps=[
 ['expedicao','Expedição e Romaneios'],['estoque','Controle de Estoque'],['rh','Recursos Humanos'],
 ['olv-fiscal','OLV Fiscal RHCS'],['reparos-claro','Status de Reparos Claro'],['fretes','Cotação de Fretes'],
 ['painel-financeiro','Painel Financeiro'],['horas-producao','Hora Extra'],['compras-cotacoes','Compras e Cotações'],
 ['despesas-reembolsos','Despesas e Reembolsos'],['vtal','Checklist de Requisitos'],['outro','Novo módulo']
].map(([key,title])=>({key,title,href:key==='rh'?'https://revilorasec.github.io/rh-livion/?v=1.8.4':
  key==='olv-fiscal'?'./olv-fiscal/index.html?v=0.3.13':'./sample/'+key+'?v=1'}));
const session={authenticated:true,user:{email:'demo@example.invalid',name:'Demonstração'},userType:'INTERNO',
  profile:'OPERACIONAL',apps:apps.map(a=>a.key),appCatalog:apps,actions:['consulta'],companies:['RHCS']};
const example='<meta charset="utf-8"><label>Rascunho <input></label><script>addEventListener("message",e=>{if(e.data.type==="PORTAL_SESSION"){window.rh=e.ports[0];rh.onmessage=m=>document.body.dataset.refreshed=m.data.token}if(e.data.type==="LIVION_APPEARANCE")document.body.dataset.theme=e.data.theme})</script>';
async function run(){
 const browser=await chromium.launch({headless:true,executablePath:process.env.LIVION_BROWSER});
 const context=await browser.newContext({viewport:{width:1366,height:780},serviceWorkers:'block'});
 const page=await context.newPage();
 const errors=[],loads=[],dialogs=[];
 let accept=false,network=true;
 page.setDefaultTimeout(5500);
 page.on('pageerror',err=>errors.push(err.message));
 page.on('dialog',d=>{dialogs.push(d.message());return accept?d.accept():d.dismiss()});
 await context.route('**/*',async route=>{
   const req=route.request(),url=new URL(req.url()),name=url.pathname;
   const reply=json=>route.fulfill({headers:{'access-control-allow-origin':site},json});
   if(name.endsWith('/portal-api/context'))return network?reply(session):route.abort();
   if(name.endsWith('/portal-api/audit-event'))return reply({});
   if(name.includes('/expedicao-api/')||name.includes('/inventory-api/')){
     if(req.method()!=='GET')errors.push(req.method()+' '+name);
     return reply({user:{...session.user,profile:'OPERACIONAL'},clients:['nokia'],permissions:{},capturedAt:new Date().toISOString(),missingNote:0,
       drafts:[],groups:[],pendingOperations:[],pendingCloudJobs:[],stock:[],dashboard:{},requesters:[],suppliers:[],recent:[],monthly:[],consumption:[],catalog:[],portal_users:[],invoices:[]});
   }
   if(name.includes('/windows/api/')){
     const key=name.split('/windows/api/')[1];
     const admin=false,mobile=false;
     const api={sessao:{logado:true,nome:'Teste',versao:'teste',admin,empresa_atual:'RHCS',empresas:[{id:'RHCS',nome:'Empresa de teste'}],permissoes:{emitir:admin},coordenacao:{tipo_cliente:mobile?'mobile':'desktop'}},
   'emissao/estado':{nivel:'ok',texto:'Emissão de NF-e ativa — Ambiente de produção (simulação)'},
   dashboard:{notas_entrada:27,notas_emitidas:14,entradas_30d:2,emitidas_30d:1,rascunhos_emitidos:4,notas_pendentes:3,clientes:2,transportadoras:1,ultimas_entradas:[{numero:16,serie:'001',valor:90,data:'2026-12-01',status:'Autorizada',nome:'Teste'}],ultimas_emitidas:[]},
   'devolucao/proxima':{proxima_nfe:99,serie:'001'},'cadastros/resumo':{total:30,clientes:15},'web/settings':{},'notas/naturezas':[]};

     if(req.method()!=='GET')errors.push(key);
     return reply(api[key]||{});
   }
   if(name.startsWith('/sample/')||name==='/rh-livion/'){
     loads.push(name);
     return route.fulfill({contentType:'text/html',body:example});
   }
   if(url.origin!==site)return route.abort();
   if(name==='/msal-browser.min.js')return route.fulfill({contentType:'text/javascript',
     body:'window.msal={PublicClientApplication:class{async handleRedirectPromise(){return {account:{}}} setActiveAccount(){} getActiveAccount(){return {}} async acquireTokenSilent(){return {accessToken:"simulated"}} logoutRedirect(){window.didLogout=true}}}'});
   const file=path.resolve(root,name==='/'?'index.html':name.slice(1));
   if(!file.startsWith(root+path.sep)||!fs.existsSync(file))return route.abort();
   return route.fulfill({path:file});
 });
 const shot=async(label,height)=>{if(process.env.TABS_CAPTURE)await page.screenshot({path:path.join(process.env.TABS_CAPTURE,'tabs-'+label+'.png'),clip:height?{x:0,y:0,width:page.viewportSize().width,height}:undefined})};
 const tab=key=>page.locator('#workspaceTabs [data-tab-key="'+key+'"]');
 const select=key=>page.locator('[data-ws-app="'+key+'"]');
 const active=key=>page.locator('#workspaceTabs [data-tab-key="'+key+'"][aria-current]').waitFor();
 const app=page.frameLocator('#workspaceFrame');
 const category=key=>page.locator('[data-category="'+key+'"] .category-name');
 try{
   await page.goto(site+'/?app=expedicao');
   await active('expedicao');
   await app.locator('input').fill('Não perder o texto');
   await category('operacao').hover();
   await select('estoque').click();
   await active('estoque');
   await app.locator('input').fill('Filtro de estoque');
   await category('gestao').focus();await page.keyboard.press('ArrowDown');
   await select('olv-fiscal').click();await active('olv-fiscal');await app.locator('.card').first().waitFor();
   await category('operacao').hover();await select('expedicao').waitFor();await shot('desktop',510);
   await page.keyboard.press('Escape');
   await page.locator('.workspace-bar [data-livion-toggle]').click();
   await app.locator('html[data-livion-theme=dark]').waitFor();
   await tab('expedicao').click();await active('expedicao');
   assert.equal(await app.locator('input').inputValue(),'Não perder o texto');
   await app.locator('body[data-theme=dark]').waitFor();
   assert.equal(await page.locator('#workspacePages iframe').count(),3);
   await category('operacao').click();await select('estoque').click();await active('estoque');
   assert.equal(await app.locator('input').inputValue(),'Filtro de estoque');
   assert.equal(loads.filter(k=>k==='/sample/estoque').length,1);
   await tab('olv-fiscal').click();await active('olv-fiscal');
   await app.locator('#usuarioMenuBotao').click();
   await app.locator('.usuario-sair').click();
   await page.locator('#homeTabs [data-tab-key=olv-fiscal]').click();await active('olv-fiscal');
   assert.equal(await page.locator('#workspacePages iframe').count(),3);
   await page.locator('#workspaceTabs .selected .tab-close').click();
   assert.equal(dialogs.length,1);await active('olv-fiscal');
   for(const width of [1240,1121,1024,620,390,320]){
     await page.setViewportSize({width,height:780});
     assert.equal(await page.locator('.workspace-bar').evaluate(b=>b.scrollWidth<=b.clientWidth),true,'Header '+width);
     await page.waitForFunction(()=>{const r=document.querySelector('#workspaceTabs .selected').getBoundingClientRect();return r.left>=0&&r.right<=innerWidth+1});
     if(width===390){await shot('mobile',495);await page.locator('#appsToggle').click();await shot('mobile-menu');await select('rh').click();await active('rh')}
   }
   await app.locator('input').fill('Exemplo RH');
   assert.ok(page.frames().some(f=>f.url().includes('rh_print=03')));
   await tab('expedicao').click();await active('expedicao');
   await tab('rh').click();await active('rh');
   assert.equal(await app.locator('input').inputValue(),'Exemplo RH');
   await app.locator('body').evaluate(()=>window.rh.postMessage({type:'RH_REFRESH',requestId:1}));
   await app.locator('[data-refreshed=simulated]').waitFor();
   accept=true;
   await page.locator('#workspaceTabs .selected .tab-close').click();await active('expedicao');
   assert.equal(await tab('rh').count(),0);
   network=false;
   await tab('estoque').click();await page.waitForFunction(()=>!document.querySelector('#workspace').hasAttribute('aria-busy'));
   await active('expedicao');network=true;
   session.apps=['expedicao'];await tab('estoque').click();
   await page.waitForFunction(()=>document.querySelectorAll('#workspacePages iframe').length===1);
   assert.equal(await page.locator('[data-ws-app]').count(),1);
   assert.equal(await app.locator('input').inputValue(),'Não perder o texto');
   await page.locator('#workspaceTabs .selected .tab-close').click();
   await page.locator('#home').waitFor();
   assert.equal(await page.locator('#workspacePages iframe').count(),0);
   session.apps=['expedicao','estoque'];
   apps[0].href='./expedicao/index.html?v=3';
   apps[1].href='./estoque.html';
   await page.setViewportSize({width:1320,height:780});
   await page.locator('[data-open=expedicao]').click();await active('expedicao');
   await app.locator('#search').fill('NF teste');
   await category('operacao').hover();await select('estoque').click();await active('estoque');
   await app.locator('#app').waitFor();
   await shot('inventory',340);
   await tab('expedicao').click();await active('expedicao');
   assert.equal(await app.locator('#search').inputValue(),'NF teste');
   await shot('shipping',360);
   await page.locator('#workspaceHome').click();
   await page.locator('#logoutBtn').evaluate(b=>b.click());
   await page.waitForFunction(()=>window.didLogout);
   assert.equal(await page.locator('#workspacePages iframe').count(),0);
   assert.deepEqual(errors,[]);
   console.log('OK: abas, formulários, menus, temas, OLV, RH, confirmação, acesso, falha de rede e saída');
 }catch(e){await shot('error');console.error(errors,dialogs);throw e}
 finally{await browser.close()}
}
run().catch(e=>{console.error(e);process.exitCode=1});
