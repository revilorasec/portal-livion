import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {createRequire} from 'node:module';
import {admin,context,draftInput,MemoryRepository} from './helpers/olv-rhcs-memory.mjs';
import {createFiscalService} from '../olv-fiscal/fiscal-service.mjs';
import {RhcsRepository} from '../olv-fiscal/rhcs-repository.mjs';
import {writeWindows} from '../olv-fiscal/rhcs-write.mjs';
const require=createRequire(import.meta.url),{JSDOM}=require(process.env.OLV_TEST_DEPS+'/node_modules/jsdom');
const script=name=>readFile(new URL('../olv-fiscal/'+name,import.meta.url),'utf8');
const [fiscal,rtc]=await Promise.all([script('fiscal-ui.js'),script('rtc-ui.js')]);
const id=2000000001;
const doc={id:crypto.randomUUID(),kind:'NFE',number:123,series:1,source_id:String(id),environment:1,status:'AUTORIZADO',protocol:'123456789012345'};
const path='/api/fiscal/nfe/rascunho/'+id;
async function review(t,{send=async()=>doc,save=async()=>({ok:true}),lookup=async()=>doc,status='RASCUNHO'}={}){
 const dom=new JSDOM('<body><div id="pagina"><button id="btnTransmitir"></button></div><div id="modalFundo"><div id="modalTitulo"></div><div id="modalCorpo"></div><div id="modalAcoes"></div></div></body>',{runScripts:'outside-only',url:'https://example.invalid/'});
 t.after(()=>dom.window.close());
 const w=dom.window,posts=[],gets=[],page=w.document;
 Object.assign(w,{paginas:{},carregarRascunhos(){},devTransmitir(){},fecharModal(){page.querySelector('#modalFundo').classList.remove('aberto');},confirm:()=>true,alert:assert.fail,
 api:async url=>{
   gets.push(url);
   if(url==='/api/fiscal/config')return {canEmit:true,homologation:{NFE:true},config:{productionEnabled:true,defaultEnvironment:'1'}};
   if(url==='/api/rascunho/'+id)return {...draftInput(),id,status,type:'DEVOLUCAO'};
   if(url===path+'?ambiente=1')return {documento:await lookup()};
   throw Error('GET inesperado '+url);
 },
 apiPost:async(url,data)=>{
   posts.push(url);
   if(url==='/api/rascunho/'+id)return save();
   if(url==='/api/fiscal/emitir')return send(data);
   throw Error('POST inesperado');
 }});
 w.eval(rtc);w.eval(fiscal);await w.olvEmitirNFe(id);
 const form=page.querySelector('#fiscalNfeForm');
 if(form)form.querySelectorAll('input[type=checkbox]').forEach(c=>c.checked=true);
 return {page,gets,posts,submit:()=>form.onsubmit({preventDefault(){}})};
}
function receipt(page){
 assert.equal(page.querySelector('#fiscalNfeForm,#btnTransmitir,button[type=submit]'),null);
 const panel=page.querySelector('#nfeResultado');
 assert.match(panel.textContent,/NF-e autorizada 123\/001/);
 assert.ok(panel.textContent.includes(doc.protocol));
 for(const ext of ['pdf','xml'])assert.ok(panel.querySelector('a[download][href="/api/fiscal/documentos/'+doc.id+'/'+ext+'"]'));
}
test('autorização substitui o formulário pelos arquivos e bloqueia o segundo toque',async t=>{
 const b=await review(t);await Promise.all([b.submit(),b.submit()]);receipt(b.page);
 assert.deepEqual(b.posts,['/api/rascunho/'+id,'/api/fiscal/emitir']);
});
test('resposta perdida após emissão recupera a mesma NF-e sem novo POST',async t=>{
 const b=await review(t,{send:async()=>{throw Error('Conexão interrompida');}});
 await b.submit();receipt(b.page);assert.equal(b.gets.at(-1),path+'?ambiente=1');assert.equal(b.posts.length,2);
});
test('rascunho finalizado em outra aba recupera PDF e XML sem assinar',async t=>{
 const b=await review(t,{save:async()=>{throw Error('Rascunho não encontrado.');}});
 await b.submit();receipt(b.page);assert.deepEqual(b.posts,['/api/rascunho/'+id]);
});
test('reabrir uma nota autorizada não abre o formulário nem grava',async t=>{
 const b=await review(t,{status:'AUTORIZADO'});receipt(b.page);assert.deepEqual(b.posts,[]);
});
test('não exibe uma nota de teste, de outro rascunho ou em processamento como autorizada',async t=>{
 for(const reply of [{...doc,environment:2},{...doc,source_id:'99'},{...doc,status:'PROCESSANDO'}]){
   const b=await review(t,{send:async()=>{throw Error('sem resposta');},lookup:async()=>reply});
   await b.submit();assert.match(b.page.body.textContent,/Confirmação pendente/);
   assert.equal(b.page.querySelector('[download],button[type=submit]'),null);
   assert.equal(b.posts.length,2);
 }
});
test('verificação pendente é só de leitura e apresenta os arquivos quando a autorização chega',async t=>{
 const b=await review(t,{send:async()=>({...doc,status:'INCERTO',protocol:null})});
 await b.submit();await b.page.querySelector('[data-check-nfe]').onclick();receipt(b.page);assert.equal(b.posts.length,2);
});
test('falha de validação com rascunho aberto mantém os campos para correção',async t=>{
 const b=await review(t,{save:async()=>{throw Error('Confira o peso');},lookup:async()=>null});
 await b.submit();assert.match(b.page.querySelector('#fiscalNfeStatus').textContent,/Confira o peso/);
 assert.equal(b.page.querySelector('button[type=submit]').disabled,false);assert.equal(b.posts.length,1);
});
test('consulta fiscal filtra origem, ambiente e espécie, sem ler XML ou certificado',async()=>{
 const service=createFiscalService({}),calls=[];
 const repo=new RhcsRepository('https://example.invalid','test',async(url,opts)=>{
   calls.push(url);assert.equal(opts.method??'GET','GET');return Response.json([doc]);
 });
 const result=await service.read(repo,path,new URLSearchParams('ambiente=1'),admin);
 assert.equal(result.documento.protocol,doc.protocol);
 assert.match(calls[0],/kind=eq.NFE&environment=eq.1&source_id=eq.2000000001/);assert.doesNotMatch(calls[0],/signed_xml|response_xml|payload/);
 await assert.rejects(service.read(repo,path,new URLSearchParams('ambiente=3'),admin));
 await assert.rejects(service.read(repo,path,new URLSearchParams('ambiente=1'),{}),e=>e.status===403);
 const summary=await service.write(repo,'/api/fiscal/emitir',null,new TextEncoder().encode(JSON.stringify({kind:'NFE',source_id:id,environment:1})),context());
 assert.equal(summary.id,doc.id);assert.equal(calls.length,2);
});
test('gravação de rascunho já autorizado orienta consultar a emissão e mantém os dados intactos',async()=>{
 const repo=new MemoryRepository(),row={...draftInput(),id,status:'AUTORIZADO'};
 repo.rows.get('webDrafts').data=[row];
 await assert.rejects(writeWindows(repo,'/api/rascunho/'+id,'POST',{fiscal:{}},context()),e=>e.code==='DRAFT_FINALIZED'&&e.status===409);
 assert.deepEqual(await repo.data('webDrafts'),[row]);assert.equal(repo.audit.size,0);
});
test('conexão perdida sem retorno imediato não oferece nova transmissão',async t=>{
 const b=await review(t,{send:async()=>{throw Error('sem resposta');},lookup:async()=>null});
 await b.submit();assert.match(b.page.body.textContent,/Confirmação pendente/);
 assert.equal(b.page.querySelector('button[type=submit]'),null);assert.equal(b.posts.length,2);
});
