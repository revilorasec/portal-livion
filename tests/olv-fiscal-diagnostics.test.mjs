import test from 'node:test';
import assert from 'node:assert/strict';
import {classifyFiscalRecord,needsFiscalXml,fiscalXmlEvidence} from '../olv-fiscal/rhcs-fiscal-diagnostics.mjs';
import {readWindows} from '../olv-fiscal/rhcs-read.mjs';
import {admin,MemoryRepository} from './helpers/olv-rhcs-memory.mjs';

const base={id:1,numero:'1944/001',serie:'001',destinatario:'Cliente teste',data:'2026-12-08T00:00:00',data_saida:'2026-12-08',quantidade_itens:1,situacao:'',chave:'3'.repeat(44),protocolo:''};
test('registros sem itens mantêm a classificação de legado incompleto do Windows',()=>{
  for(const row of [{...base,numero:'4/001',data:'2017-03-07',quantidade_itens:0,chave:'',protocolo:'131170000000001'},{...base,numero:'357/001',data:'2019-10-29',data_saida:'2019-10-16',quantidade_itens:0}]){
    const result=classifyFiscalRecord(row);assert.equal(result.pendente,false);assert.equal(result.classe,'registro_legado_incompleto');assert.equal(result.codigo,'legado_sem_itens');assert.equal(needsFiscalXml(row),false);
  }
});
test('regra estrutural também trata datas incoerentes e cabeçalho incompleto',()=>{
  assert.equal(classifyFiscalRecord({...base,data_saida:'2026-12-07'}).codigo,'data_saida_anterior_emissao');
  assert.equal(classifyFiscalRecord({...base,destinatario:''}).codigo,'estrutura_fiscal_incompleta');
  assert.equal(classifyFiscalRecord({...base,data:'31/02/2026'}).codigo,'estrutura_fiscal_incompleta');
});
test('protocolo, desfecho definitivo e XML autorizado não são pendências de retorno',()=>{
  assert.equal(classifyFiscalRecord({...base,protocolo:'131260000000001'}).codigo,'protocolo_valido');
  for(const situacao of ['Autorizada','Cancelada','Rejeitada','Denegada','Inutilizada'])assert.equal(classifyFiscalRecord({...base,situacao}).pendente,false);
  const evidence=fiscalXmlEvidence({nfeProc:{NFe:{},protNFe:{infProt:{cStat:'100',xMotivo:'Autorizado'}}}});
  assert.equal(classifyFiscalRecord(base,evidence).classe,'xml_autorizado_banco_incompleto');assert.equal(classifyFiscalRecord(base,evidence).pendente,false);
});
test('chave isolada não vira pendência; envio real ou XML sem autorização continuam visíveis',()=>{
  assert.equal(classifyFiscalRecord(base).codigo,'legado_sem_evidencia_fiscal');
  assert.equal(classifyFiscalRecord({...base,situacao:'Enviada - aguardando retorno'}).pendente,true);
  assert.equal(classifyFiscalRecord(base,{xml_encontrado:true,xml_autorizado:false}).pendente,true);
  assert.equal(classifyFiscalRecord({...base,chave:''}).classe,'rascunho');
});
test('Dashboard e detalhe usam a mesma regra, preservando registros e pendências reais',async()=>{
  const repo=new MemoryRepository(),rows=[{id_nfe:4,numnfe:'4/001',serie:'001',nomecli:'Cliente teste',dtaemi:'2017-03-07',dtasaida:'2017-03-07',situacao:'',chave:'',protocolo:'131170000000001'},
    {id_nfe:341,numnfe:'357/001',serie:'001',nomecli:'Cliente teste',dtaemi:'2019-10-29',dtasaida:'2019-10-16',situacao:'',chave:'3'.repeat(44),protocolo:''}];
  repo.rows.get('GNFE').data=structuredClone(rows);repo.rows.get('PRODUTOSNFE').data=[];
  const read=path=>readWindows(repo,path,new URLSearchParams(),admin);
  assert.equal((await read('/api/dashboard')).notas_pendentes,0);assert.equal((await read('/api/dashboard/detalhes/sem-retorno')).total,0);assert.deepEqual(await repo.data('GNFE'),rows);assert.equal(repo.audit.size,0);
  repo.rows.get('GNFE').data.push({id_nfe:2000,numnfe:'1944/001',serie:'001',nomecli:'Cliente teste',dtaemi:'2026-12-08',dtasaida:'2026-12-08',situacao:'Enviada - aguardando retorno',chave:'4'.repeat(44),protocolo:''});repo.rows.get('PRODUTOSNFE').data.push({numnfe:'1944/001'});
  assert.equal((await read('/api/dashboard')).notas_pendentes,1);const detail=await read('/api/dashboard/detalhes/sem-retorno');assert.equal(detail.total,1);assert.equal(detail.itens[0].numero,'1944/001');assert.equal(detail.itens[0].classe_diagnostico,'aguardando_retorno');
});
test('XML privado autorizado resolve a classificação sem consultar a SEFAZ ou gravar dados',async()=>{
  const repo=new MemoryRepository();repo.rows.get('GNFE').data=[{id_nfe:1,numnfe:'1944/001',serie:'001',nomecli:'Cliente teste',dtaemi:'2026-12-08',situacao:'',chave:'3'.repeat(44),protocolo:''}];repo.rows.get('PRODUTOSNFE').data=[{numnfe:'1944/001'}];repo.rows.get('documentIndex').data=[{path:'xml/'+('3'.repeat(44))+'-procNFe.xml',objectKey:'history/proof.xml'}];repo.files.set('history/proof.xml',{bytes:'<nfeProc/>',type:'application/xml'});
  const parseXML=()=>({nfeProc:{protNFe:{infProt:{cStat:'100'}}}});
  assert.equal((await readWindows(repo,'/api/dashboard',new URLSearchParams(),admin,{parseXML})).notas_pendentes,0);assert.equal(repo.audit.size,0);
  assert.equal((await readWindows(repo,'/api/dashboard',new URLSearchParams(),admin,{parseXML:()=>{throw Error('Invalid XML');}})).notas_pendentes,1);
});
