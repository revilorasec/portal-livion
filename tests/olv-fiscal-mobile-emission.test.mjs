import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {createRequire} from 'node:module';
import vm from 'node:vm';
import {MemoryRepository,context,admin,draftInput} from './helpers/olv-rhcs-memory.mjs';
import {readWindows} from '../olv-fiscal/rhcs-read.mjs';
import {writeWindows} from '../olv-fiscal/rhcs-write.mjs';
const require=createRequire(import.meta.url),{JSDOM}=require(process.env.OLV_TEST_DEPS+'/node_modules/jsdom');
const desktop=await readFile(process.env.OLV_DESKTOP_SOURCE||new URL('../olv-fiscal/desktop-portal.js',import.meta.url),'utf8');
const fiscal=await readFile(process.env.OLV_FISCAL_UI_SOURCE||new URL('../olv-fiscal/fiscal-ui.js',import.meta.url),'utf8');
const rtc=await readFile(new URL('../olv-fiscal/rtc-ui.js',import.meta.url),'utf8');
async function browser({canEmit=true}={}){
 const repo=new MemoryRepository(),input=draftInput();input.dest.uf='MG';
 repo.rows.get('webDrafts').data=[{...input,id:2000000001,nnf:1,serie:'001',label:'1/001',token:crypto.randomUUID(),status:'RASCUNHO',transp:{modfrete:'9'},volumes:{qvol:6,especie:'CAIXA',peso_b:116.4},infcpl:'Suspensão do ICMS.'}];
 const dom=new JSDOM('<body><div id="pagina"></div><div id="modalTitulo"></div><div id="modalCorpo"></div><div id="modalAcoes"></div><div id="modalFundo"></div></body>',{runScripts:'outside-only',url:'https://example.invalid/'}),w=dom.window,calls=[],alerts=[];
 let permission=canEmit,failSave=false,waitSave=null;
 w.alert=m=>alerts.push(m);w.confirm=()=>{throw Error('Não deve pedir transmissão ao abrir a conferência.');};
 w.api=async url=>{const u=new URL(url,'https://example.invalid');if(u.pathname==='/api/fiscal/config')return {canEmit:permission,config:{productionEnabled:true,defaultEnvironment:'1'},homologation:{NFE:true}};if(u.pathname==='/api/naturezas')return [{id:1,natureza:'Retorno de conserto',cfop:'5916'}];if(u.pathname==='/api/devolucao/transportadoras')return [];return readWindows(repo,u.pathname,u.searchParams,admin);};
 w.apiPost=async(url,body)=>{const path=new URL(url,'https://example.invalid').pathname;calls.push({path,body:structuredClone(body)});if(path==='/api/devolucao/salvar-rascunho'){if(waitSave)await waitSave;if(failSave)throw Error('Falha de armazenamento de teste');}if(/fiscal\/(emitir|validar)|transmitir/.test(path))throw Error('Não deve transmitir nem presumir conferência.');return writeWindows(repo,path,'POST',body,context());};
 const prefix=desktop.slice(0,desktop.indexOf('const badge'))+'const numInput=v=>String(v);let dev={};let empresaAtual="rhcs";let paginas={};async function carregarRascunhos(){}function fecharModal(){}function devBlocoReferencias(){return "";}function devTemTextoSuspensao(){return true;}function devAtualizaDestaquesObrigatorios(){}async function pgRascunhos(){}';
 vm.runInContext(prefix+'\n'+desktop.slice(desktop.indexOf('function devVolumesRascunho('),desktop.indexOf('async function excluirNotaEntrada('))+'\n'+desktop.slice(desktop.indexOf('async function devPasso4('),desktop.indexOf('async function devBaixarAutorizado(')),dom.getInternalVMContext());
 w.eval(rtc);w.eval(fiscal);
 const final=async()=>{await w.continuarRascunho(2000000001);await w.devPassoRascunhoConfig();await w.devPasso4();};
 return {dom,w,repo,calls,alerts,final,permission:v=>permission=v,failSave:v=>failSave=v,waitSave:v=>waitSave=v};
}
test('conferência final libera emissão sem baixar PDF e abre formulário fiscal sem transmitir',async()=>{
 const b=await browser();try{await b.final();assert.equal(b.w.document.getElementById('btnTransmitir').disabled,false);assert.match(b.w.document.getElementById('devEmissionStatus').textContent,/próxima tela/);await b.w.devTransmitir();assert.ok(b.w.document.getElementById('fiscalNfeForm'));assert.equal(b.w.document.getElementById('fiscalReviewed').checked,false);assert.equal(b.w.document.getElementById('rtcReviewed').checked,false);assert.equal(b.w.document.getElementById('rtcNonOnerous').checked,false);assert.equal(b.w.document.getElementById('fiscalEnvironment').value,'1');assert.equal(b.calls.some(c=>/gerar|rascunho-pdf|emitir|transmitir/.test(c.path)),false);assert.equal(b.repo.files.size,0);assert.deepEqual(b.alerts,[]);}finally{b.dom.window.close();}
});
test('número alterado é aplicado ao mesmo rascunho antes da conferência, sem geração de PDF',async()=>{
 const b=await browser();try{await b.final();b.w.document.getElementById('devNumeroEscolhido').value='2';b.w.devNumeracaoAlterada();await b.w.olvRefreshEmissionAction();assert.equal(b.w.document.getElementById('btnTransmitir').disabled,false);await b.w.devTransmitir();assert.equal((await b.repo.data('webDrafts')).length,1);assert.equal((await b.repo.data('webDrafts'))[0].nnf,2);assert.equal(b.calls.filter(c=>c.path==='/api/devolucao/numeracao').length,1);assert.ok(b.w.document.getElementById('fiscalNfeForm'));}finally{b.dom.window.close();}
});
test('permissão negada mantém botão indisponível e impede gravação na entrada fiscal',async()=>{
 const b=await browser({canEmit:false});try{await b.final();assert.equal(b.w.document.getElementById('btnTransmitir').disabled,true);const count=b.calls.length;await b.w.devTransmitir();assert.equal(b.calls.length,count);assert.equal(b.w.document.getElementById('fiscalNfeForm'),null);assert.match(b.w.document.getElementById('devEmissionStatus').textContent,/permissão/);}finally{b.dom.window.close();}
});
test('permissão é consultada novamente ao tocar, inclusive se revogada com a tela aberta',async()=>{
 const b=await browser();try{await b.final();b.permission(false);const count=b.calls.length;await b.w.devTransmitir();assert.equal(b.calls.length,count);assert.equal(b.w.document.getElementById('btnTransmitir').disabled,true);assert.equal(b.w.document.getElementById('fiscalNfeForm'),null);}finally{b.dom.window.close();}
});
test('toques repetidos abrem uma conferência e falha de armazenamento permite tentar novamente',async()=>{
 const b=await browser();try{await b.final();let release;b.waitSave(new Promise(resolve=>release=resolve));const first=b.w.devTransmitir(),second=b.w.devTransmitir();release();await Promise.all([first,second]);assert.equal(b.calls.filter(c=>c.path==='/api/devolucao/salvar-rascunho').length,1);b.w.document.getElementById('modalCorpo').innerHTML='';b.waitSave(null);b.failSave(true);await b.w.devTransmitir();assert.match(b.w.document.getElementById('devEmissionStatus').textContent,/Falha de armazenamento/);assert.equal(b.w.document.getElementById('btnTransmitir').disabled,false);assert.equal(b.w.document.getElementById('fiscalNfeForm'),null);b.failSave(false);await b.w.devTransmitir();assert.ok(b.w.document.getElementById('fiscalNfeForm'));}finally{b.dom.window.close();}
});
test('edição e conferência apresentam todos os campos com rótulos para os cartões do celular',async()=>{
 const b=await browser();try{await b.w.continuarRascunho(2000000001);const d=b.w.document;assert.ok(d.querySelector('#devRascItens textarea.dev-rasc-desc'));assert.equal(d.querySelectorAll('#devRascItens td[data-label]').length,6);assert.match(d.querySelector('#devPassos h2').textContent,/5 — Itens/);await b.w.devPassoRascunhoConfig();await b.w.devPasso4();assert.equal(d.querySelectorAll('.fiscal-itens td[data-label]').length,6);await b.w.devTransmitir();assert.equal(d.querySelectorAll('#rtcFields .fiscal-itens td[data-label]').length,7);}finally{b.dom.window.close();}
});
