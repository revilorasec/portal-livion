import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {createRequire} from 'node:module';
import vm from 'node:vm';
import {createWorkbookReader} from '../olv-fiscal/xlsx-workbook.mjs';
import {workbookRomaneio} from '../olv-fiscal/romaneio-workbook.mjs';
import {mapRomaneio} from '../olv-fiscal/rhcs-romaneio.mjs';
import {createExtensions} from '../olv-fiscal/rhcs-extensions.mjs';
import {MemoryRepository,context} from './helpers/olv-rhcs-memory.mjs';
const require=createRequire(process.env.OLV_IMPORT_DEPS?process.env.OLV_IMPORT_DEPS+'/package.json':new URL('../.build/import-deps/package.json',import.meta.url));
const ExcelJS=require('exceljs'),{JSDOM}=require('jsdom'),{XMLParser}=require('fast-xml-parser');

test('XLSX real com mesclagens vazias, fórmulas e cabeçalho deslocado conserva PN, NF, peso e volumes',async()=>{
  const workbook=new ExcelJS.Workbook(),weight=workbook.addWorksheet('01 Pesagem v2'),rom=workbook.addWorksheet('02 Romaneio v2');
  weight.mergeCells('A1:D2'); // empty merged master caused cell.text to throw
  weight.getCell('E5').value='Peso total';weight.getCell('F5').value={formula:'SUM(B32:B33)',result:22.4};
  weight.getCell('A7').value='Total peças';weight.getCell('B7').value={formula:'COUNTA(A15:A17)',result:3};
  weight.getCell('C7').value='Volumes';weight.getCell('D7').value={formula:'COUNT(A32:A33)',result:2};
  weight.getCell('I21').value={formula:'INVALID()',result:{error:'#REF!'}};
  weight.getRow(31).values=['Caixa','Peso kg','NF Cliente / Série','Status da NF','Peças na caixa','Ano'];
  weight.getRow(32).values=[1,12.4,'123/001','PARCIAL',2,2026];weight.getRow(33).values=[2,10,'123/001','PARCIAL',1,2026];
  rom.mergeCells('C1:I1');rom.getCell('C1').value='ROMANEIO';rom.mergeCells('A1:B6');
  rom.getRow(14).values=['ITEM','CAIXA','Cod. Barras','PART NUMBER','SERIAL','SLA','GARANTIA','NF NOKIA','STATUS'];
  for(let i=15;i<=17;i++)rom.getRow(i).values=[String(i-14).padStart(3,'0'),i===17?2:1,'001234','ABC','000123','14','','123','REPARADO'];
  const bytes=new Uint8Array(await workbook.xlsx.writeBuffer()),loaded=await createWorkbookReader(ExcelJS)(bytes),parsed=workbookRomaneio(loaded,mapRomaneio);
  assert.equal(loaded.worksheets[0].rows[0][1],'');assert.equal(parsed.proposal.linha_cabecalho,14);
  assert.equal(parsed.items.length,3);assert.equal(parsed.items[0].pn,'ABC');assert.equal(parsed.items[0].nf,'123');
  assert.equal(parsed.metadata.peso,22.4);assert.equal(parsed.metadata.volumes,2);assert.deepEqual(parsed.metadata.avisos,[]);
  await assert.rejects(createWorkbookReader(ExcelJS)(new Uint8Array([1,2,3])),e=>e.code==='WORKBOOK_READ'&&e.status===400);
});

async function analyzeXML(){
  const repo=new MemoryRepository(),key='35261204252011000110550010000004561123456780';
  const xml=`<nfeProc><NFe><infNFe Id="NFe${key}"><ide><nNF>456</nNF><serie>1</serie><natOp>Remessa para conserto</natOp><dhEmi>2026-12-14T10:00:00-03:00</dhEmi></ide><emit><CNPJ>04252011000110</CNPJ><xNome>Fornecedor fictício</xNome></emit><dest><CNPJ>11222333000181</CNPJ><xNome>RH Comércio TESTE</xNome></dest><det nItem="1"><prod><cProd>ABC</cProd><xProd>Peça de teste</xProd><NCM>85177900</NCM><CFOP>5915</CFOP><uCom>UN</uCom><qCom>3</qCom><vUnCom>12.50</vUnCom><vProd>37.50</vProd></prod></det><total><ICMSTot><vNF>37.50</vNF></ICMSTot></total><transp><transporta><xNome>Transportadora teste</xNome></transporta></transp></infNFe></NFe></nfeProc>`;
  const parser=new XMLParser({ignoreAttributes:false,parseTagValue:false}),ext=createExtensions({parseXML:value=>parser.parse(value)}),form=new FormData();
  form.append('arquivo',new Blob([xml],{type:'application/xml'}),'teste.xml');const req=new Request('https://test',{method:'POST',body:form});
  return {repo,ext,req,result:await ext.extendedWrite(repo,'/api/importar-xml',req,new Uint8Array(await req.arrayBuffer()),context())};
}

test('API XML retorna todos os campos da conferência e somente grava a entrada após confirmação',async()=>{
  const {repo,ext,req,result}=await analyzeXML();
  assert.deepEqual(result.avisos,[]);assert.equal(result.qtd_itens,1);assert.equal(result.cnpj_emitente,'04252011000110');
  assert.equal(result.cfop_entrada,'1915');assert.equal(result.transportadora,'Transportadora teste');
  assert.equal((await repo.data('GNFEENTRADA')).length,1);
  await ext.extendedWrite(repo,'/api/importar-xml/confirmar',req,new TextEncoder().encode(JSON.stringify({token:result.token})),context());
  assert.equal((await repo.data('GNFEENTRADA')).length,2);
  assert.equal((await repo.data('GNFEENTRADA'))[1].cfop,'1915');
  assert.equal((await repo.data('PRODUTOSNFEENTRADA')).at(-1).cfop,'1915');
});

test('confirmação com histórico grande envia só novos registros e preserva revisão, reenvio e duplicidade',async()=>{
  const {repo,ext,req,result}=await analyzeXML(),history=repo.rows.get('GNFEENTRADA').data;
  for(let i=2;i<=3000;i++)history.push({id_nfe:i,numnfe:String(i)+'/003',observacao:'histórico preservado '.repeat(80)});
  let sent;const commit=repo.commit.bind(repo);repo.commit=async(changes,ctx)=>{sent=changes;return commit(changes,ctx);};
  const ctx=context(),bytes=new TextEncoder().encode(JSON.stringify({token:result.token}));
  const confirmed=await ext.extendedWrite(repo,'/api/importar-xml/confirmar',req,bytes,ctx);
  for(const key of ['GNFEENTRADA','PRODUTOSNFEENTRADA','documentIndex']){const change=sent.find(c=>c.key===key);assert.ok(Array.isArray(change.append));assert.equal(Object.hasOwn(change,'data'),false);}
  assert.ok(JSON.stringify(sent).length<20000);assert.equal((await repo.data('GNFEENTRADA')).length,3001);
  assert.equal((await repo.data('GNFEENTRADA'))[2999].observacao,'histórico preservado '.repeat(80));
  assert.deepEqual(await ext.extendedWrite(repo,'/api/importar-xml/confirmar',req,bytes,ctx),confirmed);
  assert.equal((await repo.data('GNFEENTRADA')).length,3001);
  await assert.rejects(ext.extendedWrite(repo,'/api/importar-xml/confirmar',req,bytes,context()),/Análise de XML/);
});

const desktop=await readFile(new URL('../olv-fiscal/desktop-portal.js',import.meta.url),'utf8'),ui=await readFile(new URL('../olv-fiscal/import-ui.js',import.meta.url),'utf8');
async function page(response){
  const dom=new JSDOM('<div id="pagina"></div>',{runScripts:'dangerously'}),scope=dom.getInternalVMContext(),requests=[];
  Object.assign(scope,{empresaAtual:'rhcs',FormData,Blob,esc:value=>String(value??''),fmtMoeda:value=>'R$ '+value,confirmarImport:()=>{},requisicaoComPrazo:async(url,options)=>{requests.push({url,options});return Response.json(response.body,{status:response.status||200});},respostaApi:async r=>{const p=await r.json();if(!r.ok)throw Error(p.erro);return p;}});
  vm.runInContext('const $=s=>document.querySelector(s);\n'+desktop.slice(desktop.indexOf('function pgImportar(){'),desktop.indexOf('async function enviarXmls(files){'))+'\nfunction enviarXmls(){}'+ui+'\npgImportar();',scope);
  return {dom,scope,requests};
}

for(const action of ['selecionar','arrastar'])test('XML por '+action+' exibe prévia e permite selecionar novamente o mesmo arquivo',async()=>{
  const {result}=await analyzeXML(),{dom,scope,requests}=await page({body:result}),doc=dom.window.document,input=doc.getElementById('arqXml'),file=new Blob(['<xml/>']);Object.defineProperty(file,'name',{value:'teste.xml'});
  if(action==='selecionar'){Object.defineProperty(input,'files',{value:[file],configurable:true});input.dispatchEvent(new dom.window.Event('change'));}
  else{const event=new dom.window.Event('drop',{bubbles:true,cancelable:true});Object.defineProperty(event,'dataTransfer',{value:{files:[file]}});doc.getElementById('areaSoltar').dispatchEvent(event);}
  for(let i=0;i<10&&!doc.querySelector('#previewXml button');i++)await new Promise(resolve=>setTimeout(resolve,0));
  assert.match(doc.getElementById('previewXml').textContent,/Fornecedor fictício/);assert.equal(doc.querySelector('#previewXml button').disabled,false);assert.equal(requests.length,1);
  await scope.enviarXmls([file]);assert.equal(requests.length,2);assert.equal(input.value,'');dom.window.close();
});

test('falha de XML é visível e não impede o próximo envio',async()=>{
  const {dom,scope,requests}=await page({status:400,body:{erro:'O destinatário do XML não é a RH Comércio.'}}),file=new Blob(['<xml/>']);Object.defineProperty(file,'name',{value:'outra.xml'});
  await scope.enviarXmls([file]);assert.match(dom.window.document.getElementById('previewXml').textContent,/destinatário/);
  await scope.enviarXmls([file]);assert.equal(requests.length,2);dom.window.close();
});
