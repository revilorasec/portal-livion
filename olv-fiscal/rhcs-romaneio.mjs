import { AppError } from './domain.mjs';
import { text,normalize,digits } from './rhcs-model.mjs';
import { returnBalance,readWindows } from './rhcs-read.mjs';
import { transaction,validateReturn } from './rhcs-write.mjs';
import { workbookRomaneio,excelNumber } from './romaneio-workbook.mjs';
import { nextNFe } from './fiscal-numbering.mjs';
const fail=message=>{throw new AppError(400,'ROMANEIO',message);};
export function checkWorkbookZip(bytes){
  const view=new DataView(bytes.buffer,bytes.byteOffset,bytes.byteLength);let total=0,count=0;
  for(let offset=0;offset+46<bytes.length;offset++)if(view.getUint32(offset,true)===0x02014b50){
    const size=view.getUint32(offset+24,true),length=view.getUint16(offset+28,true)+view.getUint16(offset+30,true)+view.getUint16(offset+32,true);
    if(size===0xffffffff||++count>3000||(total+=size)>32*1024*1024)fail('Planilha acima do limite de processamento web. Divida o romaneio.');
    offset+=45+length;
  }
  if(!count)fail('O arquivo XLSX não contém uma planilha válida.');
}
export function parseCSV(source){
  const delimiter=source.split(/\r?\n/,1)[0].split(';').length>source.split(/\r?\n/,1)[0].split(',').length?';':',';
  const rows=[];let row=[],cell='',quoted=false;
  for(let i=0;i<source.length;i++){
    const c=source[i];if(c==='"'){if(quoted&&source[i+1]==='"'){cell+='"';i++;}else quoted=!quoted;}
    else if(!quoted&&(c===delimiter||c==='\n')){row.push(cell.replace(/\r$/,''));cell='';if(c==='\n'){rows.push(row);row=[];}}
    else cell+=c;
  }if(quoted)fail('CSV com aspas não fechadas.');if(cell||row.length){row.push(cell.replace(/\r$/,''));rows.push(row);}return rows;
}
export function mapRomaneio(rows,mapping={}){
  if(!rows.length||rows.length>25000)fail('Use um romaneio com até 25.000 linhas.');
  const norm=value=>normalize(value);
  const patterns={nf:/^(?:NF E|NFE|NF|NOTA(?: FISCAL)?|NUMERO DA NF)(?: |$)/,part_number:/^(?:PART NUMBER|PART NO|PARTNUMBER|PN|P N|COD PN|CODIGO PN|CODIGO|MATERIAL)(?: |$)/,quantidade:/^(?:QTD|QTDE|QTE|QNT|QUANTIDADE|QUANTITY|PECAS|NUMERO DE PECAS)(?: |$)/,caixa:/^(?:CAIXA|VOLUME|BOX|NUMERO DA CAIXA)(?: |$)/,status_peca:/^(?:STATUS|SITUACAO|RESULTADO|CONDICAO)(?: |$)/};
  const candidates=(row,name,pattern)=>row.map((v,i)=>pattern.test(norm(v))&&(name!=='nf'||!/\b(?:DEVOLUCAO|RETORNO|SAIDA|EMITENTE)\b/.test(norm(v)))?i+1:null).filter(Boolean);
  let header=Number(mapping.linha_cabecalho)||0;
  if(!header){let score=-1;rows.slice(0,100).forEach((row,i)=>{const current=Object.entries(patterns).reduce((n,[name,pattern])=>n+(candidates(row,name,pattern).length?(name==='nf'||name==='part_number'?3:1):0),0);if(current>score){score=current;header=i+1;}});}
  if(!Number.isInteger(header)||header<1||header>rows.length)fail('Linha de cabeçalho inválida.');
  const columns=rows[header-1].map((value,i)=>({numero:i+1,letra:String.fromCharCode(65+Math.floor(i/26)-1).replace('@','')+String.fromCharCode(65+i%26),titulo:text(value),exemplo:text(rows[header]?.[i])}));
  const detected=Object.fromEntries(Object.entries(patterns).map(([name,pattern])=>[name,candidates(rows[header-1],name,pattern)]));
  const fields=mapping.campos||Object.fromEntries(Object.entries(detected).map(([name,matches])=>[name,matches.length===1?matches[0]:null]));
  const proposal={linha_cabecalho:header,total_linhas:rows.length,colunas:columns,campos:fields};
  if(mapping.revisar||!fields.nf||!fields.part_number||!mapping.campos&&Object.values(detected).some(v=>v.length>1))return {mapeamento:proposal};
  if(Object.values(fields).filter(Boolean).some(v=>!Number.isInteger(v)||v<1||v>columns.length))fail('Coluna inválida.');
  if(new Set(Object.values(fields).filter(Boolean)).size!==Object.values(fields).filter(Boolean).length)fail('Cada campo precisa de uma coluna diferente.');
  const items=[];
  for(let i=header;i<rows.length;i++){
    const row=rows[i];if(!row.some(v=>text(v)))continue;
    const nf=text(row[fields.nf-1]).match(/\d{3,10}/)?.[0]||'',pn=text(row[fields.part_number-1]);if(!nf&&!pn)continue;
    const raw=fields.quantidade?row[fields.quantidade-1]:1,quantity=excelNumber(raw);
    if(!nf||!pn||!Number.isFinite(quantity)||quantity<=0)fail('Confira NF, PN e quantidade na linha '+(i+1)+'.');
    items.push({nf,pn,quantidade:quantity,caixa:fields.caixa?text(row[fields.caixa-1]):'',status:fields.status_peca?text(row[fields.status_peca-1]):''});
  }if(!items.length)fail('Nenhum item encontrado no romaneio.');return {items,proposal};
}
export async function analyzeRomaneio(repo,items,metadata={}){
 const notes=await repo.data('GNFEENTRADA'),selected=new Map(),criticos=[],avisos=[...(metadata.avisos||[])],destinations=new Set();
 for(const item of items){const number=Number(item.nf),year=metadata.notas?.[item.nf]?.ano;const candidates=notes.filter(n=>Number(text(n.numnfe).split('/')[0])===number&&(!year||text(n.dtaemi).includes(year)));
  if(candidates.length!==1){criticos.push('NF '+item.nf+': '+(candidates.length?'mais de uma nota de origem corresponde ao número.':'não encontrada no histórico.'));continue;}
  const note=candidates[0];if(!selected.has(note.id_nfe))selected.set(note.id_nfe,{note,items:[],balance:await returnBalance(repo,note)});selected.get(note.id_nfe).items.push(item);destinations.add(digits(note.c7||note.cnpj));
 }
 if(destinations.size>1)criticos.push('O romaneio reúne notas de destinatários diferentes. Separe por CNPJ.');
 const resultItems=[],summary=[],balances=[],por_nota={},used=[],withoutBalance=[];const key=v=>normalize(v).replace(/ /g,'');
 for(const {note,items:requested,balance}of selected.values()){
  const number=String(Number(text(note.numnfe).split('/')[0])),info=metadata.notas?.[number],quantities=new Map();for(const item of requested)quantities.set(item.pn,(quantities.get(item.pn)||0)+item.quantidade);
  const available=balance.itens.reduce((s,i)=>s+i.disponivel,0),status=info?.status||'PARCIAL',year=info?.ano||'';
  summary.push({numero:number,status,ano:year,quantidade:requested.reduce((s,i)=>s+i.quantidade,0),part_numbers:[...quantities].map(([part_number,quantidade])=>({part_number,quantidade}))});
  balances.push({numero:number,original:balance.original,devolvida:balance.devolvida,disponivel:available,rascunhos:balance.itens.reduce((s,i)=>s+i.reservada,0),situacao:available<=0?'sem_saldo':balance.situacao});
  if(available<=0){withoutBalance.push(number);avisos.push('NF '+number+': sem saldo; não entrará no rascunho.');continue;}
  const chosen=[];
  if(info?.status==='TOTAL'){for(const item of balance.itens)if(item.disponivel>0)chosen.push({...item,quantidade:item.disponivel});if(requested.reduce((s,i)=>s+i.quantidade,0)!==balance.original)avisos.push('NF '+number+': para devolução TOTAL foram usados os itens com saldo da nota de origem.');}
  else for(const [pn,q]of quantities){const matches=balance.itens.filter(i=>key(i.codigo)===key(pn)||key(i.descricao).includes(key(pn)));const stock=matches.reduce((s,i)=>s+i.disponivel,0);if(!matches.length){criticos.push('NF '+note.numnfe+' / PN '+pn+': item não encontrado.');continue;}if(q>stock+1e-7){criticos.push('NF '+note.numnfe+' / PN '+pn+': quantidade solicitada supera o saldo disponível.');continue;}let required=q;for(const item of matches){const take=Math.min(required,item.disponivel);if(take>0){chosen.push({...item,quantidade:take});required-=take;}if(required<=0)break;}}
  if(!chosen.length){criticos.push('NF '+note.numnfe+': nenhum item disponível para montar a nota.');continue;}
  resultItems.push(...chosen.map(item=>({...item,id_origem:item.id,numnfe_entrada:note.numnfe,nota_origem:note.numnfe,status_romaneio:status})));por_nota[note.numnfe]=info?(status==='TOTAL'?'total':'parcial'):(chosen.reduce((s,i)=>s+i.quantidade,0)>=balance.efetivo?'total':'parcial');used.push({note,number,status,year});
 }
 if(!resultItems.length)criticos.push('Não há peças disponíveis para devolução nas notas selecionadas.');
 const base=used.length&&destinations.size===1?await readWindows(repo,'/api/devolucao/base-multi',new URLSearchParams({ids:used.map(n=>n.note.id_nfe).join(',')}),{}):null;
 const list=values=>values.length<2?values.join(''):values.slice(0,-1).join(', ')+' e '+values.at(-1),phrases=[];
 for(const [status,label]of [['TOTAL','total'],['PARCIAL','parcial'],['PARCIAL E FINAL','parcial e final']]){const numbers=used.filter(n=>n.status===status).map(n=>n.number);if(numbers.length)phrases.push('Devolução '+label+(numbers.length===1?' da NF ':' das NFs ')+list(numbers)+'.');}
 const years=used.map(n=>n.year);if(years.length&&years.every(Boolean)&&new Set(years).size===1)phrases.push((years.length===1?'De ':years.length===2?'Ambas de ':'Todas de ')+years[0]+'.');
 return {resumo:{linha_cabecalho:1,notas:summary,total_pecas:items.reduce((s,i)=>s+i.quantidade,0),volumes:metadata.volumes??new Set(items.map(i=>i.caixa).filter(Boolean)).size,peso:metadata.peso||0,avisos},emissao:{dest:base?.dest||null,notas:used.map(n=>({...base?.notas?.find(b=>b.id===n.note.id_nfe),numero_nokia:n.number,status:n.status,ano:n.year})),itens:resultItems,por_nota,referencias:base?.referencias||[],volumes:{qvol:metadata.volumes??new Set(items.map(i=>i.caixa).filter(Boolean)).size,especie:'CAIXA',peso_b:metadata.peso||'',peso_l:''},infcpl_sugerida:phrases.join(' '),saldos:balances,avisos,criticos,notas_sem_saldo:withoutBalance,requer_revisao:!!withoutBalance.length&&!!resultItems.length},pode_criar:!!resultItems.length&&!criticos.length};
}
export function createRomaneioExtension({readWorkbook}){
  return async(repo,path,req,bytes,context)=>{
    if(path==='/api/romaneio/analisar'){
      const form=await new Response(bytes,{headers:{'Content-Type':req.headers.get('content-type')}}).formData(),file=form.get('arquivo');if(!(file instanceof Blob))fail('Selecione o romaneio XLSX ou CSV.');
      let rows;const data=new Uint8Array(await file.arrayBuffer());if(/\.csv$/i.test(file.name))rows=parseCSV(new TextDecoder().decode(data));else if(/\.xlsx$/i.test(file.name)){checkWorkbookZip(data);rows=await readWorkbook(data);}else fail('Use XLSX ou CSV. Para XLS antigo, salve uma cópia como XLSX.');
      let mapping;try{mapping=JSON.parse(String(form.get('mapeamento')||'{}'));}catch{fail('Mapeamento inválido.');}
      let mapped;try{mapped=Array.isArray(rows)?mapRomaneio(rows,mapping):workbookRomaneio(rows,mapRomaneio,mapping);}catch(error){fail(error.message);}if(mapped.mapeamento)throw Object.assign(new AppError(422,'COLUMN_MAPPING','Confira as colunas do romaneio.'),{details:mapped});
      const analysis=await analyzeRomaneio(repo,mapped.items,mapped.metadata),token=crypto.randomUUID();analysis.resumo.linha_cabecalho=mapped.proposal.linha_cabecalho;
      const digest=Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',data)),b=>b.toString(16).padStart(2,'0')).join('');
      const imported=(await repo.data('SICNOVO_ROMANEIOS')).find(r=>text(r.hash_arquivo)===digest)||(await repo.data('webDrafts')).find(d=>d.romaneio_hash===digest&&d.status!=='EXCLUIDO');const result={...analysis,token,arquivo:file.name,duplicado:imported?{data:imported.importado_em||imported.createdAt,usuario:imported.usuario||imported.actor,status:imported.status}:null};
      return transaction(repo,['settings'],state=>{state.settings.romaneioImports??={};for(const [key,value]of Object.entries(state.settings.romaneioImports))if(Date.parse(context.now)-Date.parse(value.createdAt)>3600000)delete state.settings.romaneioImports[key];
        if(Object.keys(state.settings.romaneioImports).length>=30)fail('Finalize os romaneios pendentes.');state.settings.romaneioImports[token]={items:mapped.items,metadata:mapped.metadata||{},arquivo:file.name,digest,actor:context.actor,createdAt:context.now};return result;
      },context);
    }
    if(path==='/api/romaneio/criar-rascunho'){
      const numbering=await nextNFe(repo),body=JSON.parse(new TextDecoder().decode(bytes)),keys=['settings','webDrafts','GNFEENTRADA','PRODUTOSNFEENTRADA','SICNOVO_DEVITENS','controls','columnTypes','CLIENTES'];
      return transaction(repo,keys,async state=>{
        const pending=state.settings.romaneioImports?.[body.token];if(!pending||pending.actor!==context.actor||Date.parse(context.now)-Date.parse(pending.createdAt)>3600000)fail('A análise expirou. Importe o romaneio novamente.');
        const view={data:async key=>state[key]},analysis=await analyzeRomaneio(view,pending.items,pending.metadata);if(!analysis.pode_criar)fail(analysis.emissao.criticos.join(' '));if(analysis.emissao.requer_revisao&&!body.confirmar_omissoes)fail('Confirme a revisão das notas sem saldo antes de continuar.');
        const id=Math.max(2000000000,...state.webDrafts.map(d=>d.id))+1,token=crypto.randomUUID(),nnf=numbering.proxima_nfe;
        const draft={id,token,nnf,serie:numbering.serie,label:nnf+'/'+numbering.serie,type:'DEVOLUCAO',dest:analysis.emissao.dest,itens:analysis.emissao.itens,referencias:analysis.emissao.referencias,romaneio_id:id,volumes:analysis.emissao.volumes,infcpl:analysis.emissao.infcpl_sugerida,
          createdAt:context.now,updatedAt:context.now,actor:context.actor,status:'TEMPORARIO',expiresAt:new Date(Date.parse(context.now)+30*60000).toISOString(),arquivo:pending.arquivo,romaneio_hash:pending.digest};
        await validateReturn(state,draft);state.webDrafts.push(draft);delete state.settings.romaneioImports[body.token];
        return {ok:true,romaneio_id:id,arquivo:pending.arquivo,emissao:analysis.emissao};
      },context);
    }
    if(path==='/api/romaneio/cancelar'){
      const body=JSON.parse(new TextDecoder().decode(bytes));return transaction(repo,['webDrafts'],state=>{const draft=state.webDrafts.find(d=>d.romaneio_id===Number(body.romaneio_id)&&d.status==='TEMPORARIO');
        if(draft){if(draft.actor!==context.actor&&!context.ctx.administrator)throw new AppError(403,'FORBIDDEN','A reserva pertence a outro usuário.');draft.status='EXCLUIDO';draft.updatedAt=context.now;}return {ok:true};
      },context);
    }
  };
}

