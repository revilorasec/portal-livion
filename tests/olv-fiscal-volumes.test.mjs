import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {createRequire} from 'node:module';
import vm from 'node:vm';
import {MemoryRepository,context,admin,draftInput} from './helpers/olv-rhcs-memory.mjs';
import {readWindows} from '../olv-fiscal/rhcs-read.mjs';
import {writeWindows} from '../olv-fiscal/rhcs-write.mjs';
import {createWindowsHandler} from '../olv-fiscal/windows-handler.mjs';
import {createDraftPDF} from '../olv-fiscal/rhcs-output.mjs';
import {draftDANFEModel} from '../olv-fiscal/nfe-danfe.mjs';
const require=createRequire(import.meta.url),deps=process.env.OLV_TEST_DEPS+'/node_modules',PDFLib=require(deps+'/pdf-lib'),{JSDOM}=require(deps+'/jsdom');
const source=await readFile(process.env.OLV_DESKTOP_SOURCE||new URL('../olv-fiscal/desktop-portal.js',import.meta.url),'utf8');
const carrier={nome:'Transportadora de teste',cnpj:'11222333000181',uf:'MG',modfrete:'1'};
function repository(volumes={qvol:6,especie:'CAIXA',peso_b:116.4,peso_l:0,marca:'IDENTIFICAÇÃO',numero:'1-6'}){
 const repo=new MemoryRepository(),input=draftInput();input.dest.uf='MG';
 repo.rows.get('webDrafts').data=[{...input,id:2000000001,nnf:1,serie:'001',label:'1/001',token:crypto.randomUUID(),status:'RASCUNHO',transp:{...carrier},volumes,infcpl:'Suspensão do ICMS.',updatedAt:'2026-12-15T10:00:00Z'}];
 return repo;
}
async function browser(repo){
 const dom=new JSDOM('<body><div id="pagina"></div></body>',{runScripts:'outside-only',url:'https://example.invalid/'}),w=dom.window,requests=[],previews=[],downloaded=[],alerts=[];
 const render=createDraftPDF(PDFLib),handler=createWindowsHandler({contextProvider:async()=>admin,repositoryFactory:()=>repo,pdfGenerator:async(draft,issuer)=>{previews.push(draftDANFEModel(draft,issuer));return render(draft,issuer);}});
 w.alert=message=>alerts.push(message);
 w.api=async url=>{const u=new URL(url,'https://example.invalid');if(u.pathname==='/api/naturezas')return [{id:1,natureza:'Retorno de conserto',cfop:'5916'}];if(u.pathname==='/api/devolucao/transportadoras')return [carrier];return readWindows(repo,u.pathname,u.searchParams,admin);};
 w.apiPost=async(url,body)=>{const path=new URL(url,'https://example.invalid').pathname;requests.push({path,body:structuredClone(body)});return writeWindows(repo,path,'POST',body,context());};
 const start=source.indexOf('function devVolumesRascunho(')>=0?source.indexOf('function devVolumesRascunho('):source.indexOf('async function continuarRascunho(');
 const prefix=source.slice(0,source.indexOf('const badge'))+'const numInput=v=>String(v);let dev={};let empresaAtual="rhcs";function fecharModal(){}function devBlocoReferencias(){return "";}function devTemTextoSuspensao(){return true;}function devAtualizaDestaquesObrigatorios(){}async function pgRascunhos(){}';
 vm.runInContext(prefix+'\n'+source.slice(start,source.indexOf('async function excluirNotaEntrada('))+'\n'+source.slice(source.indexOf('async function devPasso4('),source.indexOf('async function devBaixarAutorizado(')),dom.getInternalVMContext());
 w.devBaixarArquivo=async(url,name)=>{const response=await handler(new Request('https://example.invalid/windows'+url,{headers:{Authorization:'Bearer teste'}}));assert.equal(response.status,200);assert.equal(response.headers.get('Content-Type'),'application/pdf');const bytes=new Uint8Array(await response.arrayBuffer());assert.equal((await PDFLib.PDFDocument.load(bytes)).getPageCount(),1);downloaded.push(name);};
 const resume=async()=>{await w.continuarRascunho(2000000001);await w.devPassoRascunhoConfig();};
 const value=id=>w.document.getElementById(id).value;
 const fill=(id,value)=>{w.document.getElementById(id).value=String(value);};
 return {dom,w,resume,value,fill,requests,previews,downloaded,alerts};
}
test('retomar lê volumes do registro canônico, incluindo peso zero e espécie',async()=>{
 const repo=repository(),b=await browser(repo);try{await b.resume();assert.equal(b.value('devQvol'),'6');assert.equal(b.value('devPesoB'),'116.4');assert.equal(b.value('devPesoL'),'0');assert.equal(b.value('devEsp'),'CAIXA');}finally{b.dom.window.close();}
});
test('salvar, retomar e baixar repetidamente preserva os valores e atualiza o PDF',async()=>{
 const repo=repository(),b=await browser(repo);try{
  await b.resume();b.fill('devQvol',8);b.fill('devPesoB','126,75');b.fill('devPesoL','110,5');b.fill('devEsp','PALLETE');
  await b.w.devPasso4('salvar');await b.resume();assert.equal(b.value('devQvol'),'8');assert.equal(b.value('devPesoB'),'126.75');assert.equal(b.value('devPesoL'),'110.5');assert.equal(b.value('devEsp'),'PALLETE');
  await b.w.devPasso4('rascunho');assert.equal(b.value('devQvol'),'8');assert.equal(b.value('devPesoB'),'126.75');
  b.fill('devQvol',9);b.fill('devPesoB','150,125');await b.w.devPasso4('rascunho');await b.resume();
  assert.equal(b.value('devQvol'),'9');assert.equal(b.value('devPesoB'),'150.125');assert.equal(b.downloaded.length,2);
  assert.deepEqual(b.previews.map(p=>[p.info.transp.vol.qVol,p.info.transp.vol.pesoB]),[['8',126.75],['9',150.125]]);
  const drafts=await repo.data('webDrafts');assert.equal(drafts.length,1);assert.equal(drafts[0].volumes.marca,'IDENTIFICAÇÃO');assert.equal(drafts[0].volumes.numero,'1-6');assert.equal(drafts[0].status,'RASCUNHO');
  assert.equal(b.requests.some(r=>/emitir|transmitir|numeracao/.test(r.path)),false);assert.equal(b.alerts.some(a=>/Erro|Não foi possível/.test(a)),false);
 }finally{b.dom.window.close();}
});
test('voltar aos itens e avançar novamente conserva os pesos ainda não salvos',async()=>{
 const b=await browser(repository());try{await b.resume();b.fill('devQvol',12);b.fill('devPesoB','200,5');b.fill('devEsp','VOLUME');b.w.devPassoRascunhoItens();await b.w.devPassoRascunhoConfig();assert.equal(b.value('devQvol'),'12');assert.equal(b.value('devPesoB'),'200,5');assert.equal(b.value('devEsp'),'VOLUME');}finally{b.dom.window.close();}
});
test('a leitura mantém os campos legados de transporte compatíveis sem modificar a base',async()=>{
 const repo=repository(),saved=structuredClone(await repo.data('webDrafts')),view=await readWindows(repo,'/api/rascunho/2000000001',new URLSearchParams(),admin);
 assert.equal(view.volumes.qvol,6);assert.equal(view.transp.qvol,6);assert.equal(view.transp.peso_b,116.4);assert.deepEqual(await repo.data('webDrafts'),saved);
});
