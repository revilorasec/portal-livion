import test from 'node:test';import assert from 'node:assert/strict';import {createRequire} from 'node:module';
import {readFile} from 'node:fs/promises';
import {completeReturnDraft} from '../olv-fiscal/fiscal-draft.mjs';
import {draftDANFEModel,createNFeDANFE} from '../olv-fiscal/nfe-danfe.mjs';
import {createFiscalPDF} from '../olv-fiscal/fiscal-pdf.mjs';
import {buildNFe} from '../olv-fiscal/fiscal-xml.mjs';
import {simplesActivity,rtcItem} from '../olv-fiscal/fiscal-rtc.mjs';
import {RHCS_BRAND} from '../olv-fiscal/rhcs-brand.mjs';
import {issuer,payload} from './olv-fiscal-xml.test.mjs';
const require=createRequire(import.meta.url),deps=process.env.OLV_TEST_DEPS+'/node_modules',PDFLib=require(deps+'/pdf-lib'),bwip=require(deps+'/bwip-js'),{XMLParser}=require(deps+'/fast-xml-parser');
const tax={csosn:'400',pisCst:'08',cofinsCst:'08',paymentCode:'90',rtc:{reviewed:true,nonOnerousConfirmed:true,cst:'410',cClassTrib:'410999'}};
const parser=new XMLParser({ignoreAttributes:false,parseTagValue:false});
const options={issuer,number:1945,series:1,environment:1,cnf:12345678,issuedAt:'2026-12-14T15:00:00-03:00',payload:structuredClone(payload),tax};

test('rascunho conserva série real, CFOP de saída, peso e referências sem alterar a origem',()=>{
 const source={...payload,nnf:1945,serie:'001',itens:[{...payload.itens[0],cfop:'1915',numnfe_entrada:'123/001'}],referencias:[],volumes:{peso_b:'116.39999999999999'}},draft=completeReturnDraft(source,[{numnfe:'123/001',cnpj:payload.dest.cnpj,chave:'3'.repeat(44)}]);
 assert.equal(draft.itens[0].cfop,'5916');assert.equal(draft.volumes.peso_b,116.4);assert.deepEqual(draft.referencias,['3'.repeat(44)]);assert.equal(source.itens[0].cfop,'1915');assert.equal(source.referencias.length,0);
 const model=draftDANFEModel(draft,{...issuer,crt:'1 - Simples nacional.',uf:'31'});assert.equal(model.series,'001');assert.equal(model.info.emit.CRT,'1');assert.equal(model.info.emit.enderEmit.UF,'MG');assert.equal(model.taxPending,true);assert.equal(model.info.det[0].imposto.IBSCBS.proposed,true);assert.equal(model.info.total.IBSCBSTot,undefined);
});

test('peso com vírgula é normalizado sem alterar o rascunho salvo',()=>{
 const source={...payload,volumes:{peso_b:'116,4',peso_l:'1.234,567'}},draft=completeReturnDraft(source);
 assert.equal(draft.volumes.peso_b,116.4);assert.equal(draft.volumes.peso_l,1234.567);assert.equal(source.volumes.peso_b,'116,4');
 assert.match(buildNFe({...options,payload:{...draft,volumes:{...draft.volumes,qvol:6}}}).xml,/<pesoB>116.400<\/pesoB>/);
});

test('cabeçalho incorpora a marca somente para o emitente RH Comércio',async()=>{
 const make=cnpj=>draftDANFEModel({...payload,nnf:1945,serie:'001'}, {...issuer,cnpj});
 const pdf=await PDFLib.PDFDocument.load(await createNFeDANFE(PDFLib)(make(RHCS_BRAND.companyCNPJ))),other=await PDFLib.PDFDocument.load(await createNFeDANFE(PDFLib)(make(issuer.cnpj)));
 const images=p=>p.getPages()[0].node.Resources().lookupMaybe(PDFLib.PDFName.of('XObject'),PDFLib.PDFDict)?.keys().length||0;
 assert.equal(pdf.getPageCount(),1);assert.equal(images(pdf),1);assert.equal(images(other),0);
});

test('conferência aprovada diferencia classificação de imposto calculado e não inventa IS',async()=>{
 const model=draftDANFEModel({...payload,nnf:1945,serie:'001',fiscal:tax,updatedAt:'2026-12-14T15:00:00-03:00'},issuer);
 assert.equal(model.taxPending,false);assert.equal(model.info.det[0].prod.cAtivSN,'90');assert.equal(model.info.det[0].imposto.IBSCBS.CST,'410');assert.equal(model.info.det[0].imposto.IBSCBS.gIBSCBS,undefined);assert.equal(model.info.total.IBSCBSTot.gCBS.vCBS,0);assert.equal(model.info.total.ISTot,undefined);
 const bytes=await createNFeDANFE(PDFLib)(model),pdf=await PDFLib.PDFDocument.load(bytes);assert.equal(pdf.getPageCount(),1);assert.match(pdf.getTitle(),/Rascunho sem valor fiscal/);
});

test('DANFE autorizado usa o XML assinado quando o retorno contém só o protocolo',async()=>{
 const built=buildNFe(options),doc={kind:'NFE',status:'AUTORIZADO',environment:1,number:1945,series:1,protocol:'123456789012345',access_key:built.key,signed_xml:built.xml,response_xml:'<retEnviNFe><protNFe><infProt><nProt>123456789012345</nProt></infProt></protNFe></retEnviNFe>'};
 const bytes=await createFiscalPDF(PDFLib,bwip,xml=>parser.parse(xml))(doc),pdf=await PDFLib.PDFDocument.load(bytes);assert.equal(pdf.getPageCount(),1);assert.match(pdf.getTitle(),/DANFE/);assert.doesNotMatch(pdf.getTitle(),/Rascunho/);
});

test('DANFE com muitos itens preserva todas as páginas e dimensões A4',async()=>{
 const model=draftDANFEModel({...payload,nnf:1945,serie:'001',fiscal:tax,itens:Array.from({length:35},(_,i)=>({...payload.itens[0],codigo:'TESTE-'+i,descricao:'ITEM FICTÍCIO '+i+' COM DESCRIÇÃO PARA CONFERIR A PAGINAÇÃO'}))},issuer),bytes=await createNFeDANFE(PDFLib)(model),pdf=await PDFLib.PDFDocument.load(bytes);
 assert.ok(pdf.getPageCount()>2);for(const p of pdf.getPages()){assert.equal(p.getWidth(),595.28);assert.equal(p.getHeight(),841.89);}
});

test('XML atual do Simples contém atividade 90 após indTot e usa peso fiscal de três casas',()=>{
 const built=buildNFe({...options,payload:{...payload,itens:payload.itens.map(i=>({...i,cfop:'1915'})),volumes:{qvol:6,peso_b:'116.39999999999999'}}});
 assert.match(built.xml,/<indTot>1<\/indTot><cAtivSN>90<\/cAtivSN>/);assert.match(built.xml,/<pesoB>116.400<\/pesoB>/);assert.match(built.xml,/<refNFe>3{44}<\/refNFe>/);assert.match(built.xml,/<CFOP>5916<\/CFOP>/);assert.doesNotMatch(built.xml,/<CFOP>1915/);assert.doesNotMatch(built.xml,/<tpRegimeIBSCBS>/);
 assert.throws(()=>buildNFe({...options,payload:{...payload,referencias:[]}}),/remessa referenciada/);
});

test('alíquotas de teste de 2026 não são aplicadas ao Simples nem transportadas para 2027',()=>{
 const profile={rtc:{reviewed:true,regularConfirmed:true,rateYear:2026,cst:'000',cClassTrib:'000001',cAtivSN:'01',ibsUF:.1,ibsMun:0,cbs:.9}};
 assert.throws(()=>rtcItem(profile,{},{},0,10000n,{issuedAt:'2026-12-14',crt:'1'}),/não se aplicam/);
 assert.throws(()=>rtcItem(profile,{},{},0,10000n,{issuedAt:'2027-01-01',crt:'1'}),/ano/);
 assert.equal(simplesActivity(tax,0,{issuedAt:'2026-12-14',crt:'1'}),'90');assert.equal(simplesActivity(tax,0,{issuedAt:'2026-12-13',crt:'1'}),'');
 assert.throws(()=>simplesActivity({...tax,rtc:{...tax.rtc,cAtivSN:'01'}},0,{issuedAt:'2026-12-14'}),/atividade 90/);
});

test('formulário conserva atividade 90 no envio e exige conferência explícita dos códigos',async()=>{
 const {JSDOM}=require(deps+'/jsdom'),dom=new JSDOM('<body></body>',{runScripts:'outside-only'}),source=await readFile(new URL('../olv-fiscal/rtc-ui.js',import.meta.url),'utf8');dom.window.eval(source);
 dom.window.document.body.innerHTML=dom.window.olvRTCForm(payload,{});dom.window.olvRTCBind(payload);
 const activity=dom.window.document.querySelector('[data-rtc="cAtivSN"]');assert.equal(activity.disabled,true);assert.equal(activity.value,'90');
 const profile=dom.window.olvRTCRead();assert.equal(profile.reviewed,false);assert.equal(profile.nonOnerousConfirmed,false);assert.equal(profile.items[0].cAtivSN,'90');assert.equal(profile.items[0].cClassTrib,'410999');dom.window.close();
});

test('salvar conferência baixa a prévia sem reservar ou transmitir uma nota',async()=>{
 const {JSDOM}=require(deps+'/jsdom'),dom=new JSDOM('<body><div id="modalTitulo"></div><div id="modalCorpo"></div><div id="modalAcoes"></div><div id="modalFundo"></div></body>',{runScripts:'outside-only',url:'https://example.invalid/'}),w=dom.window,calls=[];
 const draft={...structuredClone(payload),id:123,token:'TESTE-SEM-VALOR-FISCAL',nnf:1,serie:'001',fiscal:structuredClone(tax)};
 w.api=async path=>path.startsWith('/api/rascunho/')?draft:{canEmit:true,config:{productionEnabled:false},homologation:{NFE:false}};
 w.apiPost=async(path,body)=>{calls.push({path,body});return {};};w.carregarRascunhos=async()=>{};w.paginas={};
 w.eval(await readFile(new URL('../olv-fiscal/rtc-ui.js',import.meta.url),'utf8'));w.eval(await readFile(new URL('../olv-fiscal/fiscal-ui.js',import.meta.url),'utf8'));
 await w.olvEmitirNFe(123);
 const preview=[...w.document.querySelectorAll('button')].find(b=>b.textContent==='Salvar conferência e baixar rascunho');assert.ok(preview);
 preview.click();await new Promise(resolve=>setTimeout(resolve,0));assert.equal(calls.length,0,'conferência geral não pode ser presumida');
 for(const checkbox of w.document.querySelectorAll('input[type="checkbox"][required]'))checkbox.checked=true;
 let download='';const downloaded=new Promise(resolve=>{w.HTMLAnchorElement.prototype.click=function(){download=this.getAttribute('href');resolve();};});
 preview.click();await downloaded;
 assert.deepEqual(calls.map(c=>c.path),['/api/fiscal/validar','/api/rascunho/123']);assert.equal(calls[1].body.fiscal.rtc.items[0].cAtivSN,'90');
 assert.equal(download,'/api/devolucao/rascunho-pdf/TESTE-SEM-VALOR-FISCAL');assert.match(w.document.getElementById('fiscalNfeStatus').textContent,/Nenhuma nota foi transmitida/);dom.window.close();
});
