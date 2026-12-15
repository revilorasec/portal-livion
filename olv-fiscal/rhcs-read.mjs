import { nextNFe } from './fiscal-numbering.mjs';
import {completeReturnDraft} from './fiscal-draft.mjs';
import { AppError, VERSION, allowed } from './domain.mjs';
import { amount, catalogView, catalogSuggestions, companyConfig, dateBR, digits, normalize, notesView, status, text } from './rhcs-model.mjs';
import { itemCents } from './fiscal-xml.mjs';
import {classifyFiscalRecord,needsFiscalXml,fiscalXmlEvidence} from './rhcs-fiscal-diagnostics.mjs';

async function pendingFiscalNotes(repo,notes,parseXML){
  const products=await repo.data('PRODUTOSNFE'),counts=new Map();
  for(const item of products){const number=text(item.numnfe);counts.set(number,(counts.get(number)||0)+1);}
  const diagnosed=await Promise.all(notes.map(async note=>{
    const raw=note.raw,record={...raw,id:note.id,numero:note.numero,serie:note.serie,destinatario:note.cliente,data:raw.dtaemi,data_saida:raw.dtasaida,quantidade_itens:counts.get(text(note.numero))||0,editavel:true};
    let evidence={xml_encontrado:false,xml_autorizado:false};
    if(needsFiscalXml(record)){
      const info=await documentInfo(repo,'xml',digits(record.chave));
      if(info){evidence.xml_encontrado=true;try{const file=await repo.file(info.objectKey);if(file.ok&&parseXML){const xml=await file.text();if(xml.length<=2*1024*1024&&!/<!DOCTYPE|<!ENTITY/i.test(xml))evidence=fiscalXmlEvidence(parseXML(xml));}}catch{evidence.motivo_status='XML local não pôde ser validado.';}}
    }
    return {note,classification:classifyFiscalRecord(record,evidence),evidence};
  }));
  return diagnosed.filter(item=>item.classification.pendente);
}

export async function returnBalance(repo,row){
  const [products,returns,types,controls,webDrafts]=await Promise.all(['PRODUTOSNFEENTRADA','SICNOVO_DEVITENS','columnTypes','controls','webDrafts'].map(k=>repo.data(k)));
  const items=products.filter(p=>text(p.numnfe)===text(row.numnfe));
  const adjustments=(controls.ajustes_saldo_devolucao||[]).filter(a=>a.empresa_id==='rhcs'&&text(a.numnfe_entrada)===text(row.numnfe)&&a.ativa);
  const marked=adjustments.some(a=>a.tipo==='NOTA_TOTAL');
  const result=items.map(p=>{
    const original=amount(types,'PRODUTOSNFEENTRADA','p5',p.p5);
    const returned=returns.filter(r=>Number(r.id_prodnfe)===Number(p.id_prodnfe)&&text(r.numnfe_entrada)===text(row.numnfe)).reduce((sum,r)=>sum+amount(types,'SICNOVO_DEVITENS','qtde',r.qtde),0);
    const calculated=Math.max(0,original-returned),manual=adjustments.filter(a=>a.tipo==='SALDO_ITEM'&&Number(a.id_prodnfe)===Number(p.id_prodnfe)).at(-1);
    const effective=marked?0:manual?Number(manual.saldo_efetivo):calculated;
    const reserved=webDrafts.filter(d=>['RASCUNHO','TEMPORARIO'].includes(d.status)&&(!d.expiresAt||Date.parse(d.expiresAt)>Date.now())).flatMap(d=>d.itens||[])
      .filter(i=>Number(i.id_origem)===Number(p.id_prodnfe)).reduce((sum,i)=>sum+Number(i.quantidade||0),0);
    return {id:p.id_prodnfe,codigo:p.p0,descricao:p.p1,unidade:p.p4,ncm:p.ncm,cfop:p.cfop,
      vlr_unit:amount(types,'PRODUTOSNFEENTRADA','p6',p.p6),original,devolvida:returned,saldo_calculado:calculated,
      ajuste_manual:manual?Number(manual.saldo_efetivo):null,saldo_efetivo:effective,reservada:reserved,disponivel:Math.max(0,effective-reserved)};
  });
  const sum=key=>result.reduce((total,item)=>total+item[key],0),available=sum('saldo_efetivo');
  return {situacao:!items.length?'indeterminado':available<=0?'devolvida':sum('devolvida')>0||available<sum('original')?'parcial':'aguardando',
    original:sum('original'),devolvida:sum('devolvida'),calculado:sum('saldo_calculado'),efetivo:available,marcada_total:marked,itens:result};
}
export async function documentInfo(repo,kind,key,event=null){
  if(!['xml','pdf'].includes(kind)||!/^\d{44}$/.test(key))throw new AppError(400,'DOCUMENT','Documento inválido.');
  const files=await repo.data('documentIndex');
  const matches=files.filter(file=>file.path.toLowerCase().endsWith('.'+kind)&&file.path.includes(key));
  const selected=event?matches.find(file=>/cce|evento/i.test(file.path)&&file.path.includes(String(event))):(kind==='xml'?matches.find(file=>/-procnfe\.xml$/i.test(file.path)):null)||matches.find(file=>!/cce|canc|evento/i.test(file.path.split('/').at(-1)));
  return selected||(!event&&kind==='pdf'?matches.find(file=>/cancelada/i.test(file.path)):null)||null;
}
async function draftActions(repo,drafts,ctx){
  const ids=drafts.filter(d=>d.status==='RASCUNHO'&&!d.onlyHomologation).map(d=>d.id);
  const links=new Map((await repo.fiscalDraftLinks(ids)).map(f=>[Number(f.source_id),f]));
  return draft=>{
    const link=links.get(draft.id);
    return {updatedAt:draft.updatedAt??null,reserva_fiscal:link||null,
      pode_excluir_rascunho:allowed(ctx,'RHCS','editar_rascunhos')&&draft.status==='RASCUNHO'&&!draft.onlyHomologation&&
        !draft.fiscalDocumentId&&!draft.chave&&!draft.protocolo&&!draft.authorizedAt&&!link};
  };
}
export async function noteDetail(repo,kind,id){
  const own=kind==='saida'?(await repo.data('webDrafts')).find(d=>d.id===id&&['RASCUNHO','TEMPORARIO'].includes(d.status)):null;
  if(own)return {id,numero:own.label,serie:own.serie||'001',data_emissao:dateBR(own.updatedAt),status:'rascunho',chave:'',protocolo:'',
    natureza:own.natureza,cfop:own.cfop,valor_total:own.itens.reduce((s,i)=>s+i.quantidade*i.vlr_unit,0),cliente:{nome:own.dest.nome,cnpj:own.dest.cnpj,...own.dest},
    transportadora:own.transp||{},itens:own.itens,obs:own.infcpl,cartas_correcao:[],tem_pdf:false,tem_xml:false};
  const table=kind==='entrada'?'GNFEENTRADA':'GNFE',itemsTable=kind==='entrada'?'PRODUTOSNFEENTRADA':'PRODUTOSNFE';
  const [rows,items,types]=await Promise.all([repo.data(table),repo.data(itemsTable),repo.data('columnTypes')]);
  const row=rows.find(r=>Number(r.id_nfe)===id);if(!row)throw new AppError(404,'NOT_FOUND','Nota não encontrada.');
  const key=text(row.chave),[pdf,xml,balance]=await Promise.all([key?documentInfo(repo,'pdf',key):null,key?documentInfo(repo,'xml',key):null,kind==='entrada'?returnBalance(repo,row):null]);
  return {id,numero:row.numnfe,serie:row.serie,data_emissao:dateBR(row.dtaemi),data_saida:dateBR(row.dtasaida),situacao:row.situacao,status:status(row,kind),
    chave:key,protocolo:row.protocolo,fiscal_document_id:row.doc_web_id||null,cfop:row.cfop,natureza:row.naturezaop,finalidade:row.finalidade,valor_total:amount(types,table,'valortot',row.valortot),obs:row.obs,
    cliente:{nome:row.c0||row.nomecli,endereco:row.c1,bairro:row.c3,cidade:row.c4,uf:row.c5,cep:row.c6,cnpj:row.c7||row.cnpj,ie:row.c8},
    transportadora:{nome:row.trnome,endereco:row.tr0,cidade:row.tr1,frete:row.tr4},
    itens:items.filter(i=>text(i.numnfe)===text(row.numnfe)).map(i=>({codigo:i.p0,descricao:i.p1,unidade:i.p4,quantidade:amount(types,itemsTable,'p5',i.p5),
      vlr_unit:amount(types,itemsTable,'p6',i.p6),vlr_total:amount(types,itemsTable,'p7',i.p7),cfop:i.cfop,ncm:i.ncm})),
    tem_pdf:!!pdf||!!row.doc_web_id,tem_xml:!!xml||!!row.doc_web_id,cartas_correcao:[],cancelamento:null,devolucao_saldo:balance,pode_ajustar_saldo_devolucao:true};
}
export async function readWindows(repo,path,params,ctx,{parseXML}={}){
  const get=key=>params.get(key)||'';
  if(path==='/api/sessao')return {logado:true,admin:ctx.administrator,usuario:ctx.user.email,nome:ctx.user.name,
    versao:VERSION,empresas:[{id:'rhcs',nome:'RH Comércio e Serviços'}],empresa_atual:'rhcs',permissoes:{emitir:allowed(ctx,'RHCS','editar_rascunhos'),fiscal_emitir:allowed(ctx,'RHCS','emitir'),eventos:allowed(ctx,'RHCS','eventos'),cadastros:allowed(ctx,'RHCS','cadastros'),cancelar_nfe:allowed(ctx,'RHCS','eventos')},coordenacao:{tipo_cliente:'web'}};
  if(path==='/api/emissao/estado'){const settings=(await repo.data('settings')).fiscal,production=settings?.productionEnabled&&settings?.reviewed;return {nivel:production?'ok':'aviso',texto:production?'Emissão de NF-e ativa — Ambiente de produção':'Emissão de NF-e — Ambiente de homologação, sem valor fiscal'};}
  if(path==='/api/empresa-config')return companyConfig((await repo.data('DADOSEMPRESA'))[0]);
  if(path==='/api/devolucao/proxima'){
    return nextNFe(repo);
  }
  if(path==='/api/dashboard'){
    const [incoming,outgoing,customers,carriers,drafts]=await Promise.all([notesView(repo,'entrada'),notesView(repo,'saida'),repo.data('CLIENTES'),repo.data('TRANSPORTADORA'),repo.data('webDrafts')]);
    const pending=await pendingFiscalNotes(repo,outgoing,parseXML),cut=new Date(Date.now()-30*86400000).toISOString().slice(0,10),clean=rows=>rows.slice(0,6).map(({raw,...row})=>row);
    return {empresa:'RH Comércio',notas_entrada:incoming.length,notas_emitidas:outgoing.length,clientes:customers.length,transportadoras:carriers.length,
      entradas_30d:incoming.filter(n=>n.dataISO>=cut).length,emitidas_30d:outgoing.filter(n=>n.dataISO>=cut).length,
      ultimas_entradas:clean(incoming),ultimas_emitidas:clean(outgoing),rascunhos_emitidos:drafts.filter(d=>d.status==='RASCUNHO'&&!d.onlyHomologation).length,
      notas_pendentes:pending.length,certificado:null};
  }
  if(path==='/api/notas'){
    let rows=await notesView(repo,get('tipo'),params);
    if(get('tipo')==='entrada'){
      const balances=await Promise.all(rows.map(n=>returnBalance(repo,n.raw)));
      rows=rows.map((n,i)=>({...n,devolucao:{tipo:balances[i].situacao==='devolvida'?'total':balances[i].situacao==='parcial'?'parcial':'pendente',situacao:balances[i].situacao,saldo:balances[i].efetivo}}));
      if(get('devolucao'))rows=rows.filter(n=>get('devolucao')==='devolvida'?n.devolucao.tipo==='total':n.devolucao.tipo===get('devolucao'));
    }
    return rows.map(({raw,...n})=>n);
  }
  if(path==='/api/notas/naturezas')return {itens:[...new Set((await repo.data('GNFE')).map(r=>text(r.naturezaop)).filter(Boolean))].sort().map(n=>({valor:n,rotulo:n}))};
  const detail=path.match(/^\/api\/nota\/(entrada|saida)\/(\d+)$/);if(detail){const note=await noteDetail(repo,detail[1],Number(detail[2]));if(detail[1]==='saida'&&note.status==='rascunho'){
    const draft=(await repo.data('webDrafts')).find(d=>d.id===note.id);
    if(draft)Object.assign(note,(await draftActions(repo,[draft],ctx))(draft));
  }
  note.pode_cancelar_nfe=!!note.chave&&allowed(ctx,'RHCS','eventos');return note;}
  if(path==='/api/dashboard/detalhes/rascunhos'){
    const drafts=(await repo.data('webDrafts')).filter(d=>d.status==='RASCUNHO'&&!d.onlyHomologation).filter(d=>!get('q')||normalize(JSON.stringify(d)).includes(normalize(get('q'))));
    const actions=await draftActions(repo,drafts,ctx);
    return {itens:drafts.map(d=>({...actions(d),id:d.id,numero:d.label,cliente:d.dest.nome,destinatario:d.dest.nome,cnpj:d.dest.cnpj,data:dateBR(d.updatedAt),valor:d.itens.reduce((s,i)=>s+Number(itemCents(i))/100,0),status:'rascunho',motivo:d.type==='VENDA'?'Venda · rascunho':'Devolução · rascunho',origem_registro:d.origem||'WEB'})),total:drafts.length};
  }
  if(path==='/api/dashboard/detalhes/sem-retorno'){
    const notes=await pendingFiscalNotes(repo,await notesView(repo,'saida',params),parseXML);
    return {itens:notes.map(({note:{raw,...n},classification:c,evidence:e})=>({...n,empresa:'RH Comércio',destinatario:n.cliente,situacao_local:raw.situacao,origem_classificacao:e.xml_encontrado?'banco_local_e_xml_local':'banco_local',classe_diagnostico:c.classe,motivo:c.motivo,motivo_tecnico:c.codigo,xml_encontrado:e.xml_encontrado,ultimo_codigo_status:e.codigo_status||'',ultimo_motivo:e.motivo_status||raw.situacao||'',ultima_ocorrencia:dateBR(raw.dtaemi),origem_registro:'WINDOWS'})),total:notes.length};
  }
  if(path==='/api/cadastros'||path==='/api/cadastros/resumo'){
    const {sources,config,...view}=await catalogView(repo,params);return path.endsWith('/resumo')?{resumo:view.resumo}:view;
  }
  if(path==='/api/cadastros/categorias'||path==='/api/cadastros/grupos'){
    const key=path.split('/').at(-1);return {[key]:[...(await repo.data('classification'))[key]].sort((a,b)=>text(a.nome).localeCompare(text(b.nome),'pt-BR',{sensitivity:'base'}))};
  }
  if(path==='/api/cadastros/sugestoes'){const view=await catalogView(repo,new URLSearchParams());return {sugestoes:catalogSuggestions(view.cadastros,view.config),grupos:view.grupos};}
  if(path.startsWith('/api/cadastros/')){
    const key=decodeURIComponent(path.slice('/api/cadastros/'.length)),view=await catalogView(repo,new URLSearchParams());
    const record=view.cadastros.find(c=>c.chave===key);if(record)return record;throw new AppError(404,'NOT_FOUND','Cadastro não encontrado.');
  }
  if(path==='/api/clientes'||path==='/api/transportadoras'){
    const view=await catalogView(repo,new URLSearchParams());return view.sources[path.endsWith('clientes')?'cliente':'transportadora'].filter(r=>!get('q')||normalize(JSON.stringify(r)).includes(normalize(get('q'))));
  }
  if(path==='/api/naturezas'){
    const ufs='am ac al ap ba ce df es go ma mg mt ms pa pb pe pi pr rj rn ro rr rs sc se sp to ex'.split(' ');
    return (await repo.data('NATUREZAOP')).map(r=>({id:r.id_natuop,natureza:r.natuop,cfop:r.cfop,obs:r.obs,msg:r.msgcsosn,destacaibpt:r.destacaibpt,ufs:Object.fromEntries(ufs.map(uf=>[uf.toUpperCase(),r[uf]||'0']))})).sort((a,b)=>text(a.natureza).localeCompare(text(b.natureza),'pt-BR',{sensitivity:'base'}));
  }
  if(path==='/api/regras-tributarias'||path==='/api/regras-tributarias/naturezas')return [];
  if(path==='/api/devolucao/clientes'){
    const grouped=new Map();for(const row of await repo.data('GNFEENTRADA')){
      const key=digits(row.cnpj||row.c7);if(!key)continue;if(!grouped.has(key))grouped.set(key,{cnpj:row.cnpj||row.c7,nome:row.nomecli||row.c0,qtd_notas:0});grouped.get(key).qtd_notas++;
    }return [...grouped.values()].filter(c=>!get('q')||normalize(JSON.stringify(c)).includes(normalize(get('q')))).sort((a,b)=>text(a.nome).localeCompare(text(b.nome)));
  }
  if(path==='/api/devolucao/notas-cliente'){
    const rows=(await notesView(repo,'entrada')).filter(n=>digits(n.cnpj)===digits(get('cnpj')));
    return Promise.all(rows.map(async n=>{const b=await returnBalance(repo,n.raw);return {id:n.id,numero:n.numero,data:n.data,data_iso:n.dataISO,valor:n.valor,natureza:n.natureza,status:n.status,
      devolucao:['devolvida','parcial'].includes(b.situacao)?{tipo:b.situacao==='devolvida'?'total':'parcial',rastreada:true,ajuste:b.marcada_total,saldo:b.efetivo}:null,saldo:b.efetivo,ajuste_manual:b.marcada_total};}));
  }
  if(path==='/api/devolucao/transportadoras')return (await catalogView(repo,new URLSearchParams())).sources.transportadora;
  if(path==='/api/devolucao/base-multi'){
    const ids=(get('ids')||get('id')).split(',').map(Number),rows=(await repo.data('GNFEENTRADA')).filter(r=>ids.includes(Number(r.id_nfe)));
    if(!rows.length)throw new AppError(400,'NO_INVOICES','Selecione as notas de origem.');
    const cnpjs=new Set(rows.map(r=>digits(r.c7||r.cnpj)));if(cnpjs.size!==1)throw new AppError(400,'RECIPIENT_MISMATCH','As notas devem pertencer ao mesmo destinatário.');
    const first=rows[0],customer=(await repo.data('CLIENTES')).find(c=>digits(c.cgc||c.cnpj)===digits(first.c7||first.cnpj))||{},balances=await Promise.all(rows.map(r=>returnBalance(repo,r)));
    return {dest:{nome:first.c0||first.nomecli,cnpj:first.c7||first.cnpj,ie:first.c8,endereco:first.c1,numero:first.c2||customer.numero||customer.numero_end||'S/N',numero_end:first.c2||customer.numero||customer.numero_end||'S/N',bairro:first.c3,cidade:first.c4,uf:first.c5,cep:first.c6,codmun:first.c10||customer.codmun||customer.codmunicipio||'',fone:first.c9||customer.fone||'',email:customer.email||''},
      referencias:rows.map(r=>r.chave).filter(Boolean),notas:rows.map((r,index)=>({id:r.id_nfe,numero:r.numnfe,chave:r.chave,data:dateBR(r.dtaemi),
        itens:balances[index].itens.map(i=>({...i,qtd_original:i.original,ja_devolvida:i.devolvida,saldo:i.disponivel,origem:'0'}))})),
      itens:balances.flatMap((b,index)=>b.itens.map(i=>({...i,id_origem:i.id,nota_origem:rows[index].numnfe,quantidade:i.disponivel,saldo:i.disponivel}))),avisos:[]};
  }
  const draft=path.match(/^\/api\/rascunho\/(\d+)$/);if(draft){
    const d=(await repo.data('webDrafts')).find(d=>d.id===Number(draft[1])&&d.status!=='EXCLUIDO');
    if(!d)throw new AppError(404,'NOT_FOUND','Rascunho não encontrado.');const resolved=completeReturnDraft(d,d.type==='VENDA'?[]:await repo.data('GNFEENTRADA'));return {...resolved,transp:{...resolved.transp,...resolved.volumes},numero:d.nnf+'/'+(d.serie||'001'),cliente:d.dest.nome,cnpj:d.dest.cnpj,obs:d.infcpl,editavel:d.status==='RASCUNHO'};
  }
  if(path==='/api/certificados')return [];
  return undefined;
}

