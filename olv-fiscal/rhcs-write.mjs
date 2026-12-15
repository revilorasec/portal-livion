import { nextNFe } from './fiscal-numbering.mjs';
import { completeReturnDraft } from './fiscal-draft.mjs';
import { AppError, requireAccess } from './domain.mjs';
import { companyConfig, digits, text, validCNPJ } from './rhcs-model.mjs';
import { catalogView } from './rhcs-model.mjs';
import { returnBalance } from './rhcs-read.mjs';
import { itemCents } from './fiscal-xml.mjs';
const fail=message=>{throw new AppError(400,'VALIDATION',message);};
const clean=(value,max=200)=>text(value).slice(0,max);
const plannedDate=value=>{const d=text(value);if(d&&!/^\d{4}-\d{2}-\d{2}$/.test(d))fail('Data prevista inválida.');if(d&&(!Number.isFinite(Date.parse(d))||new Date(d).toISOString().slice(0,10)!==d))fail('Data prevista inválida.');return d;};
const uuid=()=>crypto.randomUUID();
const nextId=(rows,key)=>Math.max(0,...rows.map(row=>Number(row[key])||0))+1;
export async function transaction(repo,keys,operation,context,{appendKeys=[]}={}){
  const replay=await repo.replay?.(context);if(replay!==undefined)return replay;
  const before=await Promise.all(keys.map(key=>repo.get(key,{fresh:true})));
  const data=Object.fromEntries(before.map(row=>[row.key,structuredClone(row.data)]));
  const result=await operation(data);
  return repo.commit(before.map(row=>{
    const next=data[row.key],previous=JSON.stringify(row.data),change={key:row.key,revision:row.revision};
    if(previous===JSON.stringify(next))return change;
    if(appendKeys.includes(row.key)&&Array.isArray(row.data)&&Array.isArray(next)&&next.length>row.data.length&&JSON.stringify(next.slice(0,row.data.length))===previous)
      return {...change,append:next.slice(row.data.length)};
    return {...change,data:next};
  }),{...context,result});
}
function validCatalogItem(body){
  if(!text(body.nome))fail('Informe o nome do cadastro.');
  const doc=digits(body.cnpj);if(doc&&doc.length===14&&!validCNPJ(doc))fail('CNPJ inválido.');
  if(doc&&![11,14].includes(doc.length))fail('Informe um CPF ou CNPJ completo.');
  if(body.uf&&!/^[A-Z]{2}$/.test(text(body.uf).toUpperCase()))fail('Informe a UF com duas letras.');
}
export function normalizeDraft(input){
  if(!input||!text(input.dest?.nome))fail('Informe o destinatário.');
  if(!text(input.natureza)||!/^\d{4}$/.test(text(input.cfop)))fail('Selecione a natureza da operação e o CFOP.');
  if(!Array.isArray(input.itens)||!input.itens.length||input.itens.length>1000)fail('Inclua de 1 a 1.000 itens.');
  const items=input.itens.map((item,index)=>{
    const quantity=Number(item.quantidade),price=Number(item.vlr_unit);
    if(!Number.isFinite(quantity)||quantity<=0||!Number.isFinite(price)||price<0)fail('Quantidade e valor unitário inválidos.');
    if(!text(item.descricao))fail('Informe a descrição de todos os itens.');
    return {...item,id:item.id||index+1,id_origem:item.id_origem??(input.type==='VENDA'?null:item.id??null),codigo:clean(item.codigo,60),descricao:clean(item.descricao,250),ncm:clean(item.ncm,8),
      cfop:clean(input.type==='VENDA'?item.cfop||input.cfop:input.cfop,4),unidade:clean(item.unidade||'UN',6),quantidade:quantity,vlr_unit:price,vlr_total:Number(itemCents({quantidade:quantity,vlr_unit:price}))/100};
  });
  const references=Array.isArray(input.referencias)?input.referencias:text(input.referencias).split(/[\s,;]+/).filter(Boolean);
  if(references.some(key=>!/^\d{44}$/.test(key)))fail('As chaves das notas referenciadas devem ter 44 dígitos.');
  return {type:input.type==='VENDA'?'VENDA':'DEVOLUCAO',dest:Object.fromEntries(Object.entries(input.dest).map(([k,v])=>[k,clean(v)])),itens:items,natureza:clean(input.natureza),cfop:clean(input.cfop,4),
    transp:input.transp||{},volumes:input.volumes||{},infcpl:clean(input.infcpl||input.obs,5000),referencias:[...new Set(references)],data_emissao:plannedDate(input.data_emissao),data_saida:plannedDate(input.data_saida),...(input.fiscal?{fiscal:structuredClone(input.fiscal)}:{})};
}
export async function writeWindows(repo,path,method,body,context){
  if(['/api/cadastros/sugestoes/confirmar','/api/cadastros/sugestoes/ignorar'].includes(path)){
    const view=await catalogView(repo,new URLSearchParams());if(!view.cadastros.some(r=>r.chave===body.chave))fail('Cadastro inválido da RH Comércio.');
    return transaction(repo,['classification'],data=>{
      const config=data.classification;
      if(path.endsWith('/ignorar')){if(!/^(tipo|grupo):[A-Za-z0-9_-]+$/.test(body.token||''))fail('Sugestão inválida.');config.sugestoes_ignoradas??={};config.sugestoes_ignoradas.rhcs??={};config.sugestoes_ignoradas.rhcs[body.chave]=[...new Set([...(config.sugestoes_ignoradas.rhcs[body.chave]||[]),body.token])];}
      else{config.classificacoes.rhcs??={};const row=config.classificacoes.rhcs[body.chave]??={tipos_incluidos:[],tipos_excluidos:[],categorias:[],grupo_id:null};
        if(body.especie==='grupo'){if(!config.grupos.some(g=>g.id===body.valor&&g.ativo))fail('Grupo inválido.');row.grupo_id=body.valor;}
        else if(body.especie==='tipo'){if(!['cliente','fornecedor','transportadora'].includes(body.valor))fail('Tipo inválido.');row.tipos_incluidos=[...new Set([...row.tipos_incluidos,body.valor])];row.tipos_excluidos=row.tipos_excluidos.filter(t=>t!==body.valor);}else fail('Sugestão inválida.');
        Object.assign(row,{alterado_em:context.now,usuario:context.actor,origem:'manual'});
      }return {ok:true};
    },context);
  }
  const batch=path.match(/^\/api\/cadastros\/lote\/(tipos|categorias|grupo)$/);
  if(batch){
    const view=await catalogView(repo,new URLSearchParams()),selected=new Set(body.chaves||[]);
    if(!selected.size||selected.size>2000||[...selected].some(key=>!view.cadastros.some(r=>r.chave===key)))fail('Selecione cadastros válidos da RH Comércio.');
    const result={ok:true,empresa:'RH Comércio',quantidade:selected.size,acao:body.acao,detalhe:batch[1]};
    if(!body.confirmar)return {...result,previa:true};
    return transaction(repo,['classification'],data=>{
      const config=data.classification;config.classificacoes.rhcs??={};let category=body.categoria_id;
      if(batch[1]==='categorias'){
        if(body.acao==='criar_adicionar'){
          if(!text(body.nova_categoria?.nome))fail('Informe o nome da categoria.');
          const color=body.nova_categoria.cor||'#1565C0';if(!/^#[0-9a-f]{6}$/i.test(color))fail('Cor inválida.');
          category=uuid().replaceAll('-','');config.categorias.push({id:category,nome:clean(body.nova_categoria.nome,100),descricao:clean(body.nova_categoria.descricao,500),cor:color,ativo:true,criado_em:context.now,alterado_em:context.now});
        }else if(!['adicionar','remover'].includes(body.acao)||!config.categorias.some(c=>c.id===category))fail('Categoria ou ação inválida.');
      }else if(batch[1]==='grupo'){
        if(!['definir','remover'].includes(body.acao)||body.acao==='definir'&&!config.grupos.some(g=>g.id===body.grupo_id))fail('Grupo ou ação inválida.');
      }else if(!['adicionar','remover','restaurar'].includes(body.acao)||!Array.isArray(body.tipos)||body.tipos.some(t=>!['cliente','fornecedor','transportadora'].includes(t)))fail('Tipo ou ação inválida.');
      for(const key of selected){
        const row=config.classificacoes.rhcs[key]??={tipos_incluidos:[],tipos_excluidos:[],categorias:[],grupo_id:null};
        if(batch[1]==='categorias')row.categorias=body.acao==='remover'?row.categorias.filter(id=>id!==category):[...new Set([...row.categorias,category])];
        else if(batch[1]==='grupo')row.grupo_id=body.acao==='remover'?null:body.grupo_id;
        else for(const type of body.tipos){row.tipos_incluidos=row.tipos_incluidos.filter(t=>t!==type);row.tipos_excluidos=row.tipos_excluidos.filter(t=>t!==type);if(body.acao==='adicionar')row.tipos_incluidos.push(type);if(body.acao==='remover')row.tipos_excluidos.push(type);}
        Object.assign(row,{alterado_em:context.now,usuario:context.actor,origem:'manual'});
      }return result;
    },context);
  }
  if(['/api/clientes','/api/transportadoras','/api/fornecedores-manuais'].includes(path)&&method==='POST'){
    validCatalogItem(body);
    const key=path.endsWith('clientes')?'CLIENTES':path.endsWith('transportadoras')?'TRANSPORTADORA':'SICNOVO_FORNECEDORES';
    const idKey=key==='CLIENTES'?'id_clientes':key==='TRANSPORTADORA'?'id_transp':'id';
    return transaction(repo,[key],data=>{
      const rows=data[key],id=body.id?Number(body.id):nextId(rows,idKey),previous=rows.find(r=>Number(r[idKey])===id);
      if(body.id&&!previous)throw new AppError(404,'NOT_FOUND','Cadastro não encontrado.');
      if(rows.some(r=>Number(r[idKey])!==id&&digits(r.cgc||r.cnpj)===digits(body.cnpj)&&digits(body.cnpj)))fail('Já existe um cadastro com este documento.');
      const mapped={...previous,[idKey]:id,nome:clean(body.nome),cidade:clean(body.cidade),bairro:clean(body.bairro),cep:clean(body.cep),
        email:clean(body.email),contato:clean(body.contato),estado:clean(body.uf,2).toUpperCase(),end:clean(body.endereco),cgc:clean(body.cnpj),
        inscestad:clean(body.ie),codmun:clean(body.codmun),numest:clean(body.numero),complem:clean(body.complemento),obs:clean(body.obs,2000)};
      mapped.cgc=digits(body.cnpj);
      if(key==='CLIENTES')Object.assign(mapped,{razaosocial:clean(body.razao),fone1:clean(body.fone),tipocontribuinte:clean(body.tipocontribuinte)});
      else if(key==='TRANSPORTADORA')Object.assign(mapped,{razao:clean(body.razao),tel1:clean(body.fone),uf:mapped.estado,placaveiculo:clean(body.placa)});
      else Object.assign(mapped,{...Object.fromEntries(Object.entries(body).map(([k,v])=>[k,typeof v==='string'?clean(v,2000):v])),id,cnpj:digits(body.cnpj),manual:true});
      if(previous)rows[rows.indexOf(previous)]=mapped;else rows.push(mapped);
      return {ok:true,id};
    },context);
  }
  if(['/api/clientes/excluir','/api/transportadoras/excluir','/api/fornecedores-manuais/excluir'].includes(path)){
    const key=path.includes('clientes')?'CLIENTES':path.includes('transportadoras')?'TRANSPORTADORA':'SICNOVO_FORNECEDORES';
    const idKey=key==='CLIENTES'?'id_clientes':key==='TRANSPORTADORA'?'id_transp':'id';
    return transaction(repo,[key],data=>{const before=data[key].length;data[key]=data[key].filter(r=>Number(r[idKey])!==Number(body.id));if(before===data[key].length)fail('Cadastro não encontrado.');return {ok:true};},context);
  }
  const catalog=path.match(/^\/api\/cadastros\/(categorias|grupos)(?:\/([A-Za-z0-9_-]+))?$/);
  if(catalog){
    if(!clean(body.nome,100))fail('Informe o nome.');
    if(catalog[1]==='categorias'&&body.cor&&!/^#[0-9a-fA-F]{6}$/.test(body.cor))fail('Cor inválida.');
    return transaction(repo,['classification'],data=>{
      const rows=data.classification[catalog[1]],id=catalog[2]||uuid().replaceAll('-',''),previous=rows.find(r=>r.id===id);
      if(catalog[2]&&!previous)throw new AppError(404,'NOT_FOUND','Registro não encontrado.');
      const row={...previous,id,nome:clean(body.nome,100),descricao:clean(body.descricao,500),ativo:body.ativo!==false,
        criado_em:previous?.criado_em||context.now,alterado_em:context.now,usuario:context.actor};
      if(catalog[1]==='categorias')row.cor=body.cor||'#1565C0';else row.aliases=(body.aliases||[]).map(v=>clean(v,100)).slice(0,20);
      if(previous)rows[rows.indexOf(previous)]=row;else rows.push(row);return {ok:true,id};
    },context);
  }
  const classification=path.match(/^\/api\/cadastros\/(.+)\/(tipos|categorias|grupo|classificacao)(?:\/([A-Za-z0-9_-]+))?$/);
  if(classification){
    const key=decodeURIComponent(classification[1]);if(!key.startsWith('rhcs|')||key.length>180)fail('Cadastro fora da RH Comércio.');
    return transaction(repo,['classification'],data=>{
      const config=data.classification;config.classificacoes.rhcs??={};
      const row=config.classificacoes.rhcs[key]??={tipos_incluidos:[],tipos_excluidos:[],categorias:[],grupo_id:null};
      const operation=classification[2];
      if(operation==='categorias'){
        const id=classification[3]||body.categoria_id||body.id;if(!config.categorias.some(c=>c.id===id))fail('Categoria inválida.');
        row.categorias=method==='DELETE'?row.categorias.filter(v=>v!==id):[...new Set([...row.categorias,id])];
      }else if(operation==='grupo'){
        const id=body.grupo_id||body.id;if(method!=='DELETE'&&!config.grupos.some(g=>g.id===id))fail('Grupo inválido.');row.grupo_id=method==='DELETE'?null:id;
      }else{
        const included=body.tipos_incluidos||body.incluidos||[],excluded=body.tipos_excluidos||body.excluidos||[];
        if([...included,...excluded].some(t=>!['cliente','fornecedor','transportadora'].includes(t)))fail('Tipo cadastral inválido.');
        row.tipos_incluidos=included;row.tipos_excluidos=excluded;
        if(operation==='classificacao'){
          if(body.categorias?.some(id=>!config.categorias.some(c=>c.id===id)))fail('Categoria inválida.');
          row.categorias=body.categorias||row.categorias;row.grupo_id=body.grupo_id??row.grupo_id;
        }
      }
      Object.assign(row,{alterado_em:context.now,usuario:context.actor,origem:'manual'});return {ok:true};
    },context);
  }
  if(path==='/api/empresa-config'){
    if(!body.fantasia||!body.razao||!validCNPJ(body.cnpj))fail('Informe nome fantasia, razão social e CNPJ válido.');
    return transaction(repo,['DADOSEMPRESA'],data=>{
      const row=data.DADOSEMPRESA[0],previous=companyConfig(row);
      if(digits(body.cnpj)!==digits(previous.cnpj))fail('O CNPJ desta cópia é fixo da RH Comércio.');
      const mapping={fantasia:'nome',razao:'razao',ie:'ie',im:'im',crt:'crt',cnae:'cnae',endereco:'enderemi',bairro:'bairroemi',cidade:'cidade',cep:'cep',telefone:'tel',email:'email',contato:'contato',codmun:'codmun',uf:'estado'};
      for(const [source,target]of Object.entries(mapping))if(body[source]!==undefined)row[target]=clean(body[source]);
      return {ok:true,...companyConfig(row)};
    },context);
  }
  if(path==='/api/naturezas'||path==='/api/naturezas/excluir')return transaction(repo,['NATUREZAOP'],data=>{
    const rows=data.NATUREZAOP,id=Number(body.id)||nextId(rows,'id_natuop'),previous=rows.find(r=>Number(r.id_natuop)===id);
    if(path.endsWith('/excluir')){data.NATUREZAOP=rows.filter(r=>Number(r.id_natuop)!==id);return {ok:true};}
    if(!text(body.natureza)||!/^\d{4}$/.test(text(body.cfop)))fail('Informe a natureza e o CFOP.');
    const row={...previous,id_natuop:id,natuop:clean(body.natureza),cfop:text(body.cfop),obs:clean(body.obs,4000),msgcsosn:body.msg||'',destacaibpt:!!body.destacaibpt};
    for(const [uf,value]of Object.entries(body.ufs||{})){if(!/^[A-Z]{2}$/.test(uf))fail('UF inválida.');row[uf.toLowerCase()]=clean(value,20);}
    if(previous)rows[rows.indexOf(previous)]=row;else rows.push(row);return {ok:true,id};
  },context);
  if(path==='/api/devolucao/preparar'){
    const numbering=await nextNFe(repo),draft=normalizeDraft(body);
    const keys=draft.type==='VENDA'?['webDrafts']:['webDrafts','GNFEENTRADA','PRODUTOSNFEENTRADA','SICNOVO_DEVITENS','controls','columnTypes'];
    return transaction(repo,keys,async data=>{
      let current=body.rascunho_id?data.webDrafts.find(d=>d.id===Number(body.rascunho_id)):body.romaneio_id?data.webDrafts.find(d=>d.romaneio_id===Number(body.romaneio_id)&&d.status==='TEMPORARIO'&&d.actor===context.actor):null;
      if(body.rascunho_id&&(!current||!['RASCUNHO','TEMPORARIO'].includes(current.status)))fail('Rascunho não encontrado.');
      if(body.romaneio_id&&!current)fail('Reserva do romaneio não encontrada para seu usuário.');
      if(draft.type!=='VENDA')await validateReturn(data,draft,current?.id);
      if(!current){const id=Math.max(2000000000,...data.webDrafts.map(d=>d.id))+1;current={id,token:uuid(),nnf:numbering.proxima_nfe,serie:numbering.serie,label:numbering.proxima_nfe+'/'+numbering.serie,createdAt:context.now,status:'RASCUNHO'};data.webDrafts.push(current);}
      Object.assign(current,completeReturnDraft(draft,data.GNFEENTRADA),{updatedAt:context.now,actor:context.actor,status:'RASCUNHO',expiresAt:null});
      return {ok:true,token:current.token,nnf:current.nnf,serie:current.serie,referencias:current.referencias,rascunho_id:current.id,ini:'RASCUNHO — SEM VALOR FISCAL'};
    },context);
  }
  if(['/api/devolucao/salvar-rascunho','/api/devolucao/rascunho','/api/devolucao/gerar'].includes(path)){
    const drafts=await repo.data('webDrafts'),draft=drafts.find(d=>d.token===body.token&&d.status!=='EXCLUIDO');
    if(!draft)fail('Rascunho não encontrado.');return {ok:true,id:draft.id,rascunho_id:draft.id,numero:draft.label,nnf:draft.label,
    serie:draft.serie,url:'/api/devolucao/rascunho-pdf/'+draft.token,pdf_url:'/api/devolucao/rascunho-pdf/'+draft.token,xml_url:'/api/devolucao/xml/'+draft.token,referencias:draft.referencias};
  }
  const draft=path.match(/^\/api\/rascunho\/(\d+)$/);
  if(draft)return transaction(repo,['webDrafts','GNFEENTRADA','PRODUTOSNFEENTRADA','SICNOVO_DEVITENS','controls','columnTypes'],async data=>{
    const current=data.webDrafts.find(d=>d.id===Number(draft[1]));
    if(current&&['AUTORIZADO','CANCELADO'].includes(current.status))
      throw new AppError(409,'DRAFT_FINALIZED','Esta NF-e já foi emitida. Abra Notas emitidas para consultar a situação e baixar o DANFE e o XML. Não transmita novamente.');
    if(!current||current.status!=='RASCUNHO')fail('Rascunho não encontrado.');
    const items=body.itens?.map(patch=>({...current.itens.find(i=>Number(i.id)===Number(patch.id)),...patch}))||current.itens;
    const normalized=normalizeDraft({...current,...body,itens:items,infcpl:body.obs??current.infcpl});
    if(normalized.type!=='VENDA')await validateReturn(data,normalized,current.id);
    Object.assign(current,completeReturnDraft(normalized,data.GNFEENTRADA),{updatedAt:context.now,actor:context.actor});return {ok:true,id:current.id};
  },context);
  if(path==='/api/notas-entrada/excluir')return transaction(repo,['GNFEENTRADA'],data=>{data.GNFEENTRADA=data.GNFEENTRADA.filter(r=>Number(r.id_nfe)!==Number(body.id));return {ok:true};},context);
  if(path==='/api/devolucao/numeracao')return transaction(repo,['webDrafts'],data=>{
    const draft=data.webDrafts.find(d=>d.token===body.token&&d.status==='RASCUNHO');if(!draft)fail('Rascunho não encontrado.');
    const number=Number(body.nnf);if(!Number.isInteger(number)||number<1||number>999999999)fail('Número de teste inválido.');
    if(data.webDrafts.some(d=>d.status!=='EXCLUIDO'&&d.token!==body.token&&d.nnf===number))fail('Este número já está reservado em outro rascunho de teste.');
    draft.nnf=number;return {ok:true,nnf:number,serie:'999',ini:'RASCUNHO — SEM VALOR FISCAL'};
  },context);
  const excludeDraft=path.match(/^\/api\/nota\/saida\/(\d+)\/excluir-rascunho$/);

  if(excludeDraft){
    requireAccess(context.ctx,'RHCS','editar_rascunhos');
    const reason=clean(body.motivo,500);
    if(method!=='POST'||body.confirmar!==true||reason.length<3)fail('Confirme a exclusão e informe o motivo.');
    return transaction(repo,['webDrafts'],async data=>{
      const draft=data.webDrafts.find(d=>d.id===Number(excludeDraft[1]));
      if(!draft||draft.status!=='RASCUNHO'||draft.onlyHomologation)fail('Este rascunho não está disponível para exclusão.');
      if((draft.updatedAt??null)!==body.updatedAt)throw new AppError(409,'DRAFT_CHANGED','O rascunho mudou. Atualize a lista e confira os dados antes de excluir.');
      if(draft.fiscalDocumentId||draft.chave||draft.protocolo||draft.authorizedAt||(await repo.fiscalDraftLinks([draft.id])).length)
        throw new AppError(409,'FISCAL_DRAFT_RESERVED','Este rascunho já tem uma NF-e reservada em produção. Consulte a emissão antes de prosseguir.');
      Object.assign(draft,{status:'EXCLUIDO',deletedAt:context.now,deletedBy:context.actor,deletedReason:reason});
      return {ok:true};
    },context);
  }
  if(path==='/api/preferencias-transportadoras')return transaction(repo,['SICNOVO_CLIENTETRANSP'],data=>{
    if(body.transportadora_id){
      const id=Number(body.transportadora_id);data.SICNOVO_CLIENTETRANSP=data.SICNOVO_CLIENTETRANSP.filter(r=>!(Number(r.id_transp)===id&&r.todos));
      if(body.global)data.SICNOVO_CLIENTETRANSP.push({id:nextId(data.SICNOVO_CLIENTETRANSP,'id'),id_cliente:0,id_transp:id,todos:true});return {ok:true};
    }
    if(!Number(body.cliente_id))fail('Cliente inválido.');
    data.SICNOVO_CLIENTETRANSP=data.SICNOVO_CLIENTETRANSP.filter(r=>Number(r.id_cliente)!==Number(body.cliente_id)||r.todos);
    for(const id of body.transportadoras||[])data.SICNOVO_CLIENTETRANSP.push({id:nextId(data.SICNOVO_CLIENTETRANSP,'id'),id_cliente:Number(body.cliente_id),id_transp:Number(id),todos:false});return {ok:true};
  },context);
  const balance=path.match(/^\/api\/nota\/entrada\/(\d+)\/devolucao\/(ajuste|remover-ajuste)$/);
  if(balance)return transaction(repo,['controls','GNFEENTRADA','PRODUTOSNFEENTRADA'],data=>{
    const note=data.GNFEENTRADA.find(r=>Number(r.id_nfe)===Number(balance[1]));
    const item=data.PRODUTOSNFEENTRADA.find(r=>Number(r.id_prodnfe)===Number(body.id_item)&&text(r.numnfe)===text(note?.numnfe));
    if(!note||!item)fail('Item da nota não encontrado.');if(text(body.motivo).length<5)fail('Informe o motivo do ajuste.');
    if(balance[2]==='ajuste'&&(!Number.isFinite(Number(body.saldo))||Number(body.saldo)<0))fail('Saldo inválido.');
    const controls=data.controls;controls.ajustes_saldo_devolucao??=[];controls.auditoria_saldo_devolucao??=[];
    for(const row of controls.ajustes_saldo_devolucao)if(row.empresa_id==='rhcs'&&text(row.numnfe_entrada)===text(note.numnfe)&&Number(row.id_prodnfe)===Number(item.id_prodnfe)&&row.tipo==='SALDO_ITEM')row.ativa=0;
    if(balance[2]==='ajuste')controls.ajustes_saldo_devolucao.push({id:nextId(controls.ajustes_saldo_devolucao,'id'),empresa_id:'rhcs',numnfe_entrada:note.numnfe,id_prodnfe:item.id_prodnfe,tipo:'SALDO_ITEM',saldo_efetivo:Number(body.saldo),ativa:1,criado_em:context.now,criado_por:context.actor,motivo:clean(body.motivo,1000)});
    controls.auditoria_saldo_devolucao.push({id:nextId(controls.auditoria_saldo_devolucao,'id'),empresa_id:'rhcs',numnfe_entrada:note.numnfe,id_prodnfe:item.id_prodnfe,acao:balance[2],motivo:clean(body.motivo,1000),usuario:context.actor,data:context.now});return {ok:true};
  },context);
  if(['/api/devolucao/marcar-devolvida','/api/devolucao/desfazer-ajuste'].includes(path))return transaction(repo,['controls'],async data=>{
    const notes=await repo.data('GNFEENTRADA'),row=notes.find(r=>Number(r.id_nfe)===Number(body.id)||text(r.numnfe)===text(body.numero));if(!row)fail('Nota não encontrada.');
    const controls=data.controls;controls.ajustes_saldo_devolucao??=[];
    for(const adjustment of controls.ajustes_saldo_devolucao)if(adjustment.empresa_id==='rhcs'&&text(adjustment.numnfe_entrada)===text(row.numnfe)&&adjustment.tipo==='NOTA_TOTAL')adjustment.ativa=0;
    if(path.endsWith('marcar-devolvida'))controls.ajustes_saldo_devolucao.push({id:nextId(controls.ajustes_saldo_devolucao,'id'),empresa_id:'rhcs',numnfe_entrada:row.numnfe,tipo:'NOTA_TOTAL',ativa:1,criado_em:context.now,criado_por:context.actor});return {ok:true};
  },context);
  return undefined;
}
export async function validateReturn(data,draft,excludeId){
  const view={data:async key=>key==='webDrafts'?data.webDrafts.filter(d=>d.id!==excludeId):data[key]};
  const requested=new Map();for(const item of draft.itens){
    if(!item.id_origem)fail('O item de devolução precisa de uma nota de origem.');
    requested.set(Number(item.id_origem),(requested.get(Number(item.id_origem))||0)+item.quantidade);
  }
  for(const [id,quantity]of requested){
    const product=data.PRODUTOSNFEENTRADA.find(p=>Number(p.id_prodnfe)===id),note=data.GNFEENTRADA.find(n=>text(n.numnfe)===text(product?.numnfe));
    if(!product||!note||digits(note.c7||note.cnpj)!==digits(draft.dest.cnpj))fail('A origem dos itens não corresponde ao destinatário.');
    const balance=(await returnBalance(view,note)).itens.find(i=>Number(i.id)===id);
    if(!balance||quantity>balance.disponivel+0.0000001)fail('Quantidade superior ao saldo disponível. Recarregue a nota de origem.');
    if(/^\d{44}$/.test(text(note.chave)))draft.referencias=[...new Set([...(draft.referencias||[]),text(note.chave)])];
  }
}

