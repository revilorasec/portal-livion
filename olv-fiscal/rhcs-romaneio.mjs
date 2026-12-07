import { AppError } from './domain.mjs';
import { text,normalize,digits } from './rhcs-model.mjs';
import { returnBalance,readWindows } from './rhcs-read.mjs';
import { transaction,validateReturn } from './rhcs-write.mjs';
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
  const norm=value=>normalize(value).replace(/ /g,'');
  const patterns={nf:/^(NF|NFE|NOTAFISCAL|NFDEORIGEM|NFENTRADA|NOTADEORIGEM|NUMERONF|NOTAORIGEM)$/,part_number:/^(PN|PARTNUMBER|CODIGO|CODIGOPRODUTO|MATERIAL)$/,quantidade:/^(QTD|QTDE|QUANTIDADE|QUANTITY)$/,caixa:/^(CAIXA|VOLUME|BOX)$/,status_peca:/^(STATUS|STATUSPECA|SITUACAO)$/};
  let header=Number(mapping.linha_cabecalho)||0;
  if(!header){let score=-1;rows.slice(0,40).forEach((row,i)=>{const current=Object.values(patterns).filter(pattern=>row.some(c=>pattern.test(norm(c)))).length;if(current>score){score=current;header=i+1;}});}
  if(!Number.isInteger(header)||header<1||header>rows.length)fail('Linha de cabeçalho inválida.');
  const columns=rows[header-1].map((value,i)=>({numero:i+1,letra:String.fromCharCode(65+Math.floor(i/26)-1).replace('@','')+String.fromCharCode(65+i%26),titulo:text(value),exemplo:text(rows[header]?.[i])}));
  const fields=mapping.campos||Object.fromEntries(Object.entries(patterns).map(([name,pattern])=>[name,columns.find(c=>pattern.test(norm(c.titulo)))?.numero||null]));
  const proposal={linha_cabecalho:header,total_linhas:rows.length,colunas:columns,campos:fields};
  if(mapping.revisar||!fields.nf||!fields.part_number)return {mapeamento:proposal};
  if(Object.values(fields).filter(Boolean).some(v=>!Number.isInteger(v)||v<1||v>columns.length))fail('Coluna inválida.');
  if(new Set(Object.values(fields).filter(Boolean)).size!==Object.values(fields).filter(Boolean).length)fail('Cada campo precisa de uma coluna diferente.');
  const items=[];
  for(let i=header;i<rows.length;i++){
    const row=rows[i];if(!row.some(v=>text(v)))continue;
    const nf=text(row[fields.nf-1]),pn=text(row[fields.part_number-1]);if(!nf&&!pn)continue;
    const raw=fields.quantidade?row[fields.quantidade-1]:1,quantity=typeof raw==='number'?raw:Number(text(raw).replace(',','.'));
    if(!nf||!pn||!Number.isFinite(quantity)||quantity<=0)fail('Confira NF, PN e quantidade na linha '+(i+1)+'.');
    items.push({nf,pn,quantidade:quantity,caixa:fields.caixa?text(row[fields.caixa-1]):'',status:fields.status_peca?text(row[fields.status_peca-1]):''});
  }if(!items.length)fail('Nenhum item encontrado no romaneio.');return {items,proposal};
}
export async function analyzeRomaneio(repo,items){
  const notes=await repo.data('GNFEENTRADA'),selected=new Map(),criticos=[],avisos=[],destinations=new Set();
  for(const item of items){
    const number=Number(item.nf.split('/')[0].replace(/\D/g,''));
    const candidates=notes.filter(n=>Number(text(n.numnfe).split('/')[0])===number);
    if(candidates.length!==1){criticos.push('NF '+item.nf+': '+(candidates.length?'mais de uma nota de origem corresponde ao número.':'não encontrada no histórico.'));continue;}
    const note=candidates[0];if(!selected.has(note.id_nfe))selected.set(note.id_nfe,{note,items:[],balance:await returnBalance(repo,note)});
    selected.get(note.id_nfe).items.push(item);destinations.add(digits(note.c7||note.cnpj));
  }
  if(destinations.size>1)criticos.push('O romaneio reúne notas de destinatários diferentes. Separe por CNPJ.');
  const resultItems=[],summary=[],balances=[],por_nota={};
  for(const {note,items:requested,balance}of selected.values()){
    const quantities=new Map();for(const item of requested)quantities.set(item.pn,(quantities.get(item.pn)||0)+item.quantidade);
    let quantity=0;
    for(const [pn,q]of quantities){
      const matches=balance.itens.filter(i=>normalize(i.codigo)===normalize(pn)||normalize(text(i.descricao).split(/\s+-\s+|,/)[0])===normalize(pn));
      if(matches.length!==1){criticos.push('NF '+note.numnfe+' / PN '+pn+': '+(matches.length?'mais de um item correspondente.':'item não encontrado.'));continue;}
      const item=matches[0];if(q>item.disponivel+1e-7){criticos.push('NF '+note.numnfe+' / PN '+pn+': quantidade solicitada supera o saldo disponível.');continue;}
      resultItems.push({...item,id_origem:item.id,numnfe_entrada:note.numnfe,nota_origem:note.numnfe,quantidade:q,status_romaneio:requested.find(r=>r.pn===pn)?.status||'ROMANEIO'});quantity+=q;
    }
    summary.push({numero:note.numnfe,status:note.situacao||'Histórico',quantidade:requested.reduce((s,i)=>s+i.quantidade,0),part_numbers:[...quantities].map(([part_number,quantidade])=>({part_number,quantidade}))});
    balances.push({numero:note.numnfe,original:balance.original,devolvida:balance.devolvida,disponivel:balance.itens.reduce((s,i)=>s+i.disponivel,0),rascunhos:balance.itens.reduce((s,i)=>s+i.reservada,0),situacao:balance.situacao});por_nota[note.numnfe]=quantity>=balance.efetivo?'total':'parcial';
  }
  const first=[...selected.values()][0]?.note;
  const base=first&&destinations.size===1?await readWindows(repo,'/api/devolucao/base-multi',new URLSearchParams({ids:[...selected.keys()].join(',')}),{}):null;
  return {resumo:{linha_cabecalho:1,notas:summary,total_pecas:items.reduce((s,i)=>s+i.quantidade,0),volumes:new Set(items.map(i=>i.caixa).filter(Boolean)).size,peso:0,avisos},
    emissao:{dest:base?.dest||null,notas:base?.notas||[],itens:resultItems,por_nota,referencias:base?.referencias||[],volumes:{qvol:new Set(items.map(i=>i.caixa).filter(Boolean)).size,especie:'CAIXA',peso_b:''},infcpl_sugerida:'',saldos:balances,avisos,criticos,requer_revisao:false},pode_criar:!!resultItems.length&&!criticos.length};
}
export function createRomaneioExtension({readWorkbook}){
  return async(repo,path,req,bytes,context)=>{
    if(path==='/api/romaneio/analisar'){
      const form=await new Response(bytes,{headers:{'Content-Type':req.headers.get('content-type')}}).formData(),file=form.get('arquivo');if(!(file instanceof Blob))fail('Selecione o romaneio XLSX ou CSV.');
      let rows;const data=new Uint8Array(await file.arrayBuffer());if(/\.csv$/i.test(file.name))rows=parseCSV(new TextDecoder().decode(data));else if(/\.xlsx$/i.test(file.name)){checkWorkbookZip(data);rows=await readWorkbook(data);}else fail('Use XLSX ou CSV. Para XLS antigo, salve uma cópia como XLSX.');
      let mapping;try{mapping=JSON.parse(String(form.get('mapeamento')||'{}'));}catch{fail('Mapeamento inválido.');}
      const mapped=mapRomaneio(rows,mapping);if(mapped.mapeamento)throw Object.assign(new AppError(422,'COLUMN_MAPPING','Confira as colunas do romaneio.'),{details:mapped});
      const analysis=await analyzeRomaneio(repo,mapped.items),token=crypto.randomUUID();analysis.resumo.linha_cabecalho=mapped.proposal.linha_cabecalho;
      const digest=Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',data)),b=>b.toString(16).padStart(2,'0')).join('');
      const result={...analysis,token,arquivo:file.name,duplicado:null};
      return transaction(repo,['settings'],state=>{state.settings.romaneioImports??={};for(const [key,value]of Object.entries(state.settings.romaneioImports))if(Date.parse(context.now)-Date.parse(value.createdAt)>3600000)delete state.settings.romaneioImports[key];
        if(Object.keys(state.settings.romaneioImports).length>=30)fail('Finalize os romaneios pendentes.');state.settings.romaneioImports[token]={items:mapped.items,arquivo:file.name,digest,actor:context.actor,createdAt:context.now};return result;
      },context);
    }
    if(path==='/api/romaneio/criar-rascunho'){
      const body=JSON.parse(new TextDecoder().decode(bytes)),keys=['settings','webDrafts','GNFEENTRADA','PRODUTOSNFEENTRADA','SICNOVO_DEVITENS','controls','columnTypes'];
      return transaction(repo,keys,async state=>{
        const pending=state.settings.romaneioImports?.[body.token];if(!pending||pending.actor!==context.actor||Date.parse(context.now)-Date.parse(pending.createdAt)>3600000)fail('A análise expirou. Importe o romaneio novamente.');
        const view={data:async key=>state[key]},analysis=await analyzeRomaneio(view,pending.items);if(!analysis.pode_criar)fail(analysis.emissao.criticos.join(' '));
        const id=Math.max(2000000000,...state.webDrafts.map(d=>d.id))+1,token=crypto.randomUUID(),nnf=Math.max(0,...state.webDrafts.map(d=>Number(d.nnf)||0))+1;
        const draft={id,token,nnf,serie:'999',label:'HML-'+(id-2000000000),type:'DEVOLUCAO',dest:analysis.emissao.dest,itens:analysis.emissao.itens,referencias:analysis.emissao.referencias,romaneio_id:id,
          createdAt:context.now,updatedAt:context.now,actor:context.actor,status:'TEMPORARIO',expiresAt:new Date(Date.parse(context.now)+30*60000).toISOString(),arquivo:pending.arquivo};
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

