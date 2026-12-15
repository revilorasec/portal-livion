import test from 'node:test';
import assert from 'node:assert/strict';
import {MemoryRepository,admin,context,draftInput} from './helpers/olv-rhcs-memory.mjs';
import {readWindows,returnBalance} from '../olv-fiscal/rhcs-read.mjs';
import {writeWindows} from '../olv-fiscal/rhcs-write.mjs';
import {RhcsRepository} from '../olv-fiscal/rhcs-repository.mjs';
import {createWindowsHandler} from '../olv-fiscal/windows-handler.mjs';

const list=(repo,user=admin)=>readWindows(repo,'/api/dashboard/detalhes/rascunhos',new URLSearchParams(),user);
const prepare=async()=>{
 const repo=new MemoryRepository();
 const saved=await writeWindows(repo,'/api/devolucao/preparar','POST',{...draftInput(),volumes:{peso_b:'1.234,567',peso_l:'116.4',qvol:'6'}},context());
 const [draft]=await repo.data('webDrafts');
 const body={motivo:'Rascunho abandonado',confirmar:true,updatedAt:draft.updatedAt};
 const path='/api/nota/saida/'+draft.id+'/excluir-rascunho';
 const remove=(patch={},user=admin)=>writeWindows(repo,path,'POST',{...body,...patch},{...context(),ctx:user});
 return {repo,draft,remove,saved};
};
test('preparar e salvar usam a mesma precisão de peso e preservam quantidade, zero e campos vazios',async()=>{
 const {repo,draft}=await prepare();
 assert.deepEqual(draft.volumes,{peso_b:1234.567,peso_l:116.4,qvol:'6'});
 await writeWindows(repo,'/api/rascunho/'+draft.id,'POST',{volumes:{peso_b:'0',peso_l:'',qvol:'6'}},context());
 assert.deepEqual((await repo.data('webDrafts'))[0].volumes,{peso_b:0,peso_l:'',qvol:'6'});
});
test('exclusão confirmada é lógica, auditada e libera o saldo sem alterar numeração',async()=>{
 const {repo,draft,remove,saved}=await prepare();
 const balance=async()=>(await returnBalance(repo,(await repo.data('GNFEENTRADA'))[0])).itens[0].disponivel;
 assert.equal(await balance(),5);
 assert.equal((await list(repo)).itens[0].pode_excluir_rascunho,true);
 assert.equal((await readWindows(repo,'/api/nota/saida/'+draft.id,new URLSearchParams(),admin)).pode_excluir_rascunho,true);
 assert.deepEqual(await remove(),{ok:true});
 const [deleted]=await repo.data('webDrafts');
 assert.equal(deleted.status,'EXCLUIDO');assert.equal(deleted.deletedBy,admin.user.email);
 assert.equal(deleted.deletedReason,'Rascunho abandonado');assert.ok(deleted.deletedAt);
 assert.equal(deleted.nnf,saved.nnf);assert.equal(await balance(),8);
 assert.equal((await list(repo)).total,0);
 await assert.rejects(remove());
 await assert.rejects(writeWindows(repo,'/api/devolucao/preparar','POST',{...draftInput(),rascunho_id:draft.id},context()));
 await assert.rejects(writeWindows(repo,'/api/devolucao/numeracao','POST',{token:draft.token,nnf:99},context()));
 const handler=createWindowsHandler({contextProvider:async()=>admin,repositoryFactory:()=>repo});
 for(const path of ['rascunho/'+draft.id,'devolucao/xml/'+draft.token,'devolucao/rascunho-pdf/'+draft.token]){
  const resp=await handler(new Request('https://example.invalid/windows/api/'+path,{headers:{Authorization:'Bearer teste'}}));
  assert.equal(resp.status,404);
 }
});
test('a exclusão protege a versão visualizada, as permissões e as reservas mesmo depois de listar',async()=>{
 const {repo,draft,remove}=await prepare();
 const viewer={...admin,administrator:false,actions:['olv-fiscal.visualizar']};
 assert.equal((await list(repo,viewer)).itens[0].pode_excluir_rascunho,false);
 await assert.rejects(remove({},viewer),e=>e.status===403);
 await assert.rejects(remove({motivo:' '}));await assert.rejects(remove({confirmar:false}));
 await assert.rejects(remove({updatedAt:'versão antiga'}),e=>e.code==='DRAFT_CHANGED');
 for(const status of ['PREPARADO','ASSINADO','ENVIANDO','INCERTO','REJEITADO','PROCESSANDO','AUTORIZADO','CANCELADO']){
   repo.links=[{source_id:String(draft.id),status,number:123,series:1}];
   const [row]=(await list(repo)).itens;
   assert.equal(row.pode_excluir_rascunho,false);assert.equal(row.reserva_fiscal.status,status);
   await assert.rejects(remove(),e=>e.code==='FISCAL_DRAFT_RESERVED');
 }
 repo.links=[];draft.status='AUTORIZADO';
 await assert.rejects(remove());assert.equal((await repo.data('webDrafts'))[0].status,'AUTORIZADO');
});
test('conflito de origem P0001 tem mensagem específica e não divulga detalhes internos',async()=>{
 for(const message of ['FISCAL_SOURCE_CHANGED','FISCAL_SOURCE_MISSING','FISCAL_DRAFT_RESERVED']){
   const repo=new RhcsRepository('https://example.invalid','test',async()=>Response.json({code:'P0001',message,details:'privado'},{status:400}));
   await assert.rejects(repo.fiscalDraftLinks([1]),e=>e.status===409&&e.code===message&&!/privado|armazenamento|P0001/.test(e.message));
 }
});
