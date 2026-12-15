import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {createRequire} from 'node:module';
const require=createRequire(import.meta.url),deps=process.env.OLV_TEST_DEPS+'/node_modules',{JSDOM}=require(deps+'/jsdom');
const file=path=>readFile(new URL('../olv-fiscal/'+path,import.meta.url),'utf8'),[html,menuSource,deliverySource,bridgeSource]=await Promise.all(['index.html','menu-mobile.js','file-delivery.js','portal-bridge.js'].map(file));
function dialogAPI(w){w.HTMLDialogElement.prototype.showModal=function(){this.setAttribute('open','');};w.HTMLDialogElement.prototype.close=function(){this.removeAttribute('open');this.dispatchEvent(new w.Event('close'));};}
test('a página carrega o menu móvel e o compartilhamento antes de iniciar a interface',()=>{
 const dom=new JSDOM(html),d=dom.window.document,paths=[...d.querySelectorAll('script[src]')].map(s=>s.getAttribute('src').split('?')[0]);
 assert.ok(d.getElementById('painelMenuFiscal'));assert.ok(d.getElementById('abrirMenuFiscal'));assert.ok(paths.indexOf('./menu-mobile.js')<paths.indexOf('./portal-ui.js'));assert.ok(paths.indexOf('./file-delivery.js')<paths.indexOf('./desktop-portal.js'));dom.window.close();
});
test('menu móvel usa os mesmos links e permissões, fecha ao navegar e retorna ao desktop',async()=>{
 const dom=new JSDOM(html,{runScripts:'outside-only',url:'https://example.invalid/'}),w=dom.window,d=w.document,callbacks=[];dialogAPI(w);w.fecharMenuUsuario=()=>{};
 const media={matches:true,addEventListener:(_event,cb)=>callbacks.push(cb)};w.matchMedia=()=>media;
 const link=d.querySelector('[data-pagina="rascunhos"]'),restricted=d.querySelector('[data-pagina="usuarios"]');d.getElementById('appPrincipal').style.display='flex';restricted.style.display='none';let navigations=0;link.onclick=()=>navigations++;
 w.eval(menuSource);const panel=d.getElementById('painelMenuFiscal');assert.ok(d.getElementById('appPrincipal').classList.contains('menu-compacto'));assert.equal(panel.contains(link),true);assert.equal(restricted.style.display,'none');assert.equal(d.querySelectorAll('#selEmpresa').length,1);
 d.getElementById('abrirMenuFiscal').click();assert.ok(panel.open);assert.equal(d.getElementById('abrirMenuFiscal').getAttribute('aria-expanded'),'true');link.click();assert.equal(navigations,1);assert.equal(panel.open,false);
 d.getElementById('abrirMenuFiscal').click();d.getElementById('appPrincipal').style.display='none';await new Promise(resolve=>setTimeout(resolve,0));assert.equal(panel.open,false);
 media.matches=false;callbacks[0]();assert.equal(panel.contains(link),false);assert.equal(d.querySelector('#appPrincipal > .sidebar').contains(link),true);dom.window.close();
});
async function sharing({canShare=true,active=true,mobile=true,cancel=false}={}){
 const dom=new JSDOM('<body></body>',{runScripts:'outside-only',url:'https://example.invalid/'}),w=dom.window,calls=[],saved=[],requested=[];dialogAPI(w);w.Blob=Blob;w.File=File;w.matchMedia=()=>({matches:mobile});
 Object.defineProperty(w.navigator,'userActivation',{value:{isActive:active},configurable:true});
 w.navigator.canShare=typeof canShare==='function'?canShare:()=>canShare;
 w.navigator.share=async data=>{calls.push(data);if(cancel)throw new w.DOMException('Cancelado','AbortError');};
 w.URL.createObjectURL=blob=>{saved.push(blob);return 'blob:https://example.invalid/file';};w.URL.revokeObjectURL=()=>{};w.HTMLAnchorElement.prototype.click=function(){requested.push(this.download);};
 w.eval(deliverySource);return {dom,w,calls,saved,requested};
}
test('PDF móvel abre o compartilhamento com o arquivo e sem expor links ou credenciais',async()=>{
 const b=await sharing();try{b.w.fetch=async()=>new Response('%PDF-teste',{headers:{'Content-Type':'application/pdf','Content-Disposition':'attachment; filename="RASCUNHO_1.pdf"'}});await b.w.olvFileDelivery.download('/api/devolucao/rascunho-pdf/test');assert.equal(b.calls.length,1);const data=b.calls[0];assert.equal(data.files[0].name,'RASCUNHO_1.pdf');assert.equal(data.files[0].type,'application/pdf');assert.equal(await data.files[0].text(),'%PDF-teste');assert.deepEqual(Object.keys(data).sort(),['files','title']);assert.equal(b.saved.length,0);}finally{b.dom.window.close();}
});
test('arquivo lento fica pronto para um novo toque, sem repetir a geração ou o download',async()=>{
 const b=await sharing({active:false});try{let reads=0;b.w.fetch=async()=>{reads++;return new Response('%PDF-pronto',{headers:{'Content-Type':'application/pdf'}});};await b.w.olvFileDelivery.download('/api/fiscal/documentos/test/pdf','NF_1.pdf');assert.equal(b.calls.length,0);b.w.navigator.userActivation.isActive=true;await b.w.document.querySelector('[data-file-share]').onclick();assert.equal(b.calls.length,1);assert.equal(reads,1);assert.equal(b.saved.length,0);}finally{b.dom.window.close();}
});
test('cancelar o compartilhamento não baixa automaticamente nem perde o arquivo',async()=>{
 const b=await sharing({cancel:true});try{await b.w.olvFileDelivery.deliver(new File(['%PDF-teste'],'NF_1.pdf',{type:'application/pdf'}));assert.match(b.w.document.querySelector('.arquivo-fiscal-status').textContent,/cancelado/);assert.equal(b.saved.length,0);assert.equal(b.w.document.querySelector('[data-file-share]').disabled,false);b.w.document.querySelector('[data-file-save]').click();assert.deepEqual(b.requested,['NF_1.pdf']);}finally{b.dom.window.close();}
});
test('XML mantém extensão e bytes; navegador incompatível oferece o original sem simular compartilhamento',async()=>{
 const xml='<?xml version="1.0"?><NFe>TESTE</NFe>',b=await sharing({canShare:false});try{b.w.fetch=async()=>new Response(xml,{headers:{'Content-Type':'application/xml','Content-Disposition':'attachment; filename="NFE_1.xml"'}});await b.w.olvFileDelivery.download('/api/fiscal/documentos/test/xml');assert.equal(b.calls.length,0);assert.equal(b.saved.length,0);assert.equal(b.w.document.querySelector('[data-file-share]').hidden,true);assert.match(b.w.document.querySelector('.arquivo-fiscal-status').textContent,/XML original/);b.w.document.querySelector('[data-file-save]').click();assert.deepEqual(b.requested,['NFE_1.xml']);assert.equal(await b.saved[0].text(),xml);}finally{b.dom.window.close();}
});
test('XML é compartilhado diretamente quando o navegador aceita esse tipo de arquivo',async()=>{
 const b=await sharing();try{await b.w.olvFileDelivery.deliver(new File(['<NFe/>'],'NFE_1.xml',{type:'application/xml'}));assert.equal(b.calls[0].files[0].name,'NFE_1.xml');assert.equal(b.saved.length,0);}finally{b.dom.window.close();}
});
test('desktop mantém o download habitual e erros não produzem arquivos inválidos',async()=>{
 const b=await sharing({mobile:false});try{await b.w.olvFileDelivery.deliver(new File(['%PDF-teste'],'NF_1.pdf',{type:'application/pdf'}));assert.deepEqual(b.requested,['NF_1.pdf']);assert.equal(b.calls.length,0);b.w.fetch=async()=>Response.json({erro:'Arquivo indisponível'},{status:404});await assert.rejects(()=>b.w.olvFileDelivery.download('/api/test'),/Arquivo indisponível/);assert.equal(b.saved.length,1);}finally{b.dom.window.close();}
});
test('links de XML/PDF do histórico e dos eventos passam pelo mesmo fluxo de arquivos',async()=>{
 const dom=new JSDOM('<a href="/api/fiscal/eventos/123/xml" download>XML do evento</a>',{runScripts:'outside-only',url:'https://example.invalid/'}),w=dom.window,calls=[];w.fetch=async()=>Response.json({});w.Headers=Headers;w.Request=Request;w.Response=Response;w.olvFileDelivery={download:async(...args)=>calls.push(args)};w.eval(bridgeSource);const event=new w.MouseEvent('click',{bubbles:true,cancelable:true});w.document.querySelector('a').dispatchEvent(event);await new Promise(resolve=>setTimeout(resolve,0));assert.equal(event.defaultPrevented,true);assert.equal(calls.length,1);assert.match(calls[0][0],/\/api\/fiscal\/eventos\/123\/xml$/);dom.window.close();
});
