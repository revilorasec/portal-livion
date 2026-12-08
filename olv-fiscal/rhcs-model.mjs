import { AppError } from './domain.mjs';
export const text=value=>String(value??'').trim();
export const normalize=value=>{let tokens=text(value).normalize('NFKD').replace(/[\u0300-\u036f]/g,'').toUpperCase().replace(/[^A-Z0-9]+/g,' ').trim().split(/\s+/);if(tokens.slice(-2).join(' ')==='S A')tokens=tokens.slice(0,-2);return tokens.filter(x=>x&&!['SA','LTDA','EIRELI','ME','EPP'].includes(x)).join(' ');};
export const digits=value=>text(value).replace(/\D/g,'');
export const dateBR=value=>/^\d{4}-\d{2}-\d{2}/.test(text(value))?`${text(value).slice(8,10)}/${text(value).slice(5,7)}/${text(value).slice(0,4)}`:text(value);
export const status=(row,kind='saida')=>{
  const s=text(row.situacao).toLowerCase();
  for(const [pattern,label]of [['autorizad','autorizada'],['cancelad','cancelada'],['cancelamento','cancelada'],['denegad','denegada'],['rejei','rejeitada'],['manual','manual']])if(s.includes(pattern))return label;
  if(s)return 'outra';
  return kind==='saida'&&!text(row.chave)&&!text(row.protocolo)?'rascunho':'pendente';
};
export function amount(types,table,column,value){
  if(value==null||value==='')return 0;
  if(typeof value==='number'||['Decimal','float','int'].includes(types?.[table]?.[column]))return Number(value);
  return Number(String(value).replace(/[^\d,.-]/g,'').replace(/\./g,'').replace(',','.'))||0;
}
export function validCNPJ(value){
  const n=digits(value);if(n.length!==14||new Set(n).size===1)return false;
  for(const [length,weights]of [[12,[5,4,3,2,9,8,7,6,5,4,3,2]],[13,[6,5,4,3,2,9,8,7,6,5,4,3,2]]]){
    const r=weights.reduce((sum,w,i)=>sum+Number(n[i])*w,0)%11;if(Number(n[length])!==(r<2?0:11-r))return false;
  }return true;
}
export function sourceCatalogs(customers,carriers,incoming,manual){
  const map=(r,fields)=>Object.fromEntries(Object.entries(fields).map(([target,source])=>[target,r[source]??null]));
  const common={nome:'nome',cidade:'cidade',bairro:'bairro',cep:'cep',cnpj:'cgc',ie:'inscestad',email:'email',contato:'contato',endereco:'end',uf:'estado'};
  return {
    cliente:customers.map(r=>map(r,{...common,id:'id_clientes',razao:'razaosocial',numero:'numest',complemento:'complem',fone:'fone1',codmun:'codmun',tipocontribuinte:'tipocontribuinte'})),
    transportadora:carriers.map(r=>map(r,{...common,id:'id_transp',razao:'razao',fone:'tel1',placa:'placaveiculo'})),
    fornecedor:[...incoming].sort((a,b)=>Number(b.id_nfe)-Number(a.id_nfe)).map(r=>({id:r.id_nfe,nome:r.c0||r.nomecli,razao:r.c0||r.nomecli,cnpj:r.c7||r.cnpj,ie:r.c8,endereco:r.c1,numero:r.c2,bairro:r.c3,cidade:r.c4,uf:r.c5,manual:false})).concat(manual.map(r=>({...r,id:'manual:'+r.id,canonicalId:'manual_'+r.id,manual:true}))),
  };
}
export function buildEntities(sources,config){
  const priority={cliente:0,fornecedor:1,transportadora:2},types=Object.keys(priority),entities=new Map();
  for(const origin of types)for(const row of sources[origin]||[]){
    const key=validCNPJ(row.cnpj)?'rhcs|cnpj|'+digits(row.cnpj):'rhcs|'+origin+'|'+text(row.canonicalId||row.id);
    if(!entities.has(key))entities.set(key,{chave:key,empresa:'rhcs',referencias:[]});
    const e=entities.get(key);if(!e.referencias.some(r=>r.origem===origin&&String(r.id)===String(row.id)))e.referencias.push({...row,origem:origin});
  }
  const result=[];
  for(const e of entities.values()){
    const refs=[...e.referencias].sort((a,b)=>priority[a.origem]-priority[b.origem]);
    const preferred=key=>text(refs.find(r=>text(r[key]))?.[key]);
    const cls=config.classificacoes?.rhcs?.[e.chave]||{},auto=[...new Set(refs.map(r=>r.origem))];
    const included=cls.tipos_incluidos||[],excluded=cls.tipos_excluidos||[],manual=!!(included.length||excluded.length||cls.categorias?.length||cls.grupo_id);
    const categories=(cls.categorias||[]).map(id=>config.categorias.find(c=>c.id===id)).filter(Boolean),group=config.grupos.find(g=>g.id===cls.grupo_id)||null;
    Object.assign(e,Object.fromEntries(['cnpj','razao','nome','ie','endereco','numero','complemento','bairro','cidade','uf','cep','fone','email'].map(k=>[k,preferred(k)])));
    e.razao=e.razao||e.nome;
    Object.assign(e,{fontes:auto,identificadores_fontes:refs.map(r=>({origem:r.origem,id:r.id})),nomes_fontes:refs.filter(r=>text(r.razao||r.nome)).map(r=>({origem:r.origem,nome:text(r.razao||r.nome)})),
      tipos_automaticos:auto,tipos_incluidos:included,tipos_excluidos:excluded,tipos:types.filter(t=>(auto.includes(t)||included.includes(t))&&!excluded.includes(t)),
      categorias:categories,grupo:group,divergencia:new Set(refs.map(r=>normalize(r.razao||r.nome)).filter(Boolean)).size>1,
      origem_classificacao:manual?(auto.length?'mista':'manual'):'automatica',classificacao:{alterado_em:cls.alterado_em??null,usuario:cls.usuario??null,origem:cls.origem??null}});
    e.avisos=e.divergencia?['Nomes divergentes entre as fontes; nenhum dado fiscal foi corrigido.']:[];result.push(e);
  }
  return result.sort((a,b)=>normalize(a.razao||a.nome).localeCompare(normalize(b.razao||b.nome)));
}
export function catalogSummary(entities,config){return {total:entities.length,
  clientes:entities.filter(e=>e.tipos.includes('cliente')).length,fornecedores:entities.filter(e=>e.tipos.includes('fornecedor')).length,
  transportadoras:entities.filter(e=>e.tipos.includes('transportadora')).length,multiplos_tipos:entities.filter(e=>e.tipos.length>1).length,
  sem_categoria:entities.filter(e=>!e.categorias.length).length,sem_grupo:entities.filter(e=>!e.grupo?.ativo).length,
  categorias_ativas:config.categorias.filter(c=>c.ativo).length,grupos_ativos:config.grupos.filter(g=>g.ativo).length};}
export function catalogSuggestions(entities,config){
  const roots=new Map(),result=[];
  for(const entity of entities)if(entity.grupo&&validCNPJ(entity.cnpj)){if(!roots.has(entity.grupo.id))roots.set(entity.grupo.id,new Set());roots.get(entity.grupo.id).add(digits(entity.cnpj).slice(0,8));}
  for(const entity of entities){
    const ignored=config.sugestoes_ignoradas?.rhcs?.[entity.chave]||[],base={cadastro:entity.razao||entity.nome,chave:entity.chave,cnpj:entity.cnpj};
    for(const type of entity.tipos_automaticos)if(!ignored.includes('tipo:'+type))result.push({...base,especie:'tipo',valor:type,evidencia:'Presente na fonte '+type+'.',confianca:'alta',ja_efetivo:true});
    if(entity.grupo)continue;const name=' '+normalize(entity.razao+' '+entity.nome)+' ',candidates=[];
    for(const group of config.grupos.filter(g=>g.ativo)){
      if(ignored.includes('grupo:'+group.id))continue;
      const terms=[group.nome,...(group.aliases||[])].map(normalize).filter(t=>t.length>=3&&!['GRUPO','EMPRESA','BRASIL','SERVICOS','COMERCIO'].includes(t)),found=terms.filter(term=>name.includes(' '+term+' '));
      const sameRoot=validCNPJ(entity.cnpj)&&roots.get(group.id)?.has(digits(entity.cnpj).slice(0,8));
      if(sameRoot||found.length)candidates.push({group,score:sameRoot?95:90,evidence:sameRoot?'Raiz de CNPJ igual à de cadastro já confirmado no grupo.':'Termo completo “'+found.sort((a,b)=>b.length-a.length)[0]+'” encontrado no nome.'});
    }
    candidates.sort((a,b)=>b.score-a.score||normalize(a.group.nome).localeCompare(normalize(b.group.nome)));
    if(candidates.length&&!(candidates[1]?.score===candidates[0].score)){const c=candidates[0];result.push({...base,especie:'grupo',valor:c.group.id,rotulo:c.group.nome,evidencia:c.evidence,confianca:'alta',ja_efetivo:false});}
  }return result.sort((a,b)=>normalize(a.cadastro).localeCompare(normalize(b.cadastro)));
}
export function filterEntities(entities,params){
  const get=k=>params.get(k)||'',truth=k=>['1','true','sim'].includes(get(k)),types=get('modulo')?[get('modulo')]:get('tipos').split(',').filter(Boolean);
  const matches=entities.filter(e=>{
    if(types.length&&!(get('modo_tipos')==='todos'?types.every(t=>e.tipos.includes(t)):types.some(t=>e.tipos.includes(t))))return false;
    if(truth('sem_categoria')&&e.categorias.length||get('categoria_id')&&!e.categorias.some(c=>c.id===get('categoria_id')))return false;
    if(truth('sem_grupo')&&e.grupo?.ativo||get('grupo_id')&&e.grupo?.id!==get('grupo_id'))return false;
    if(get('classificacao')==='automatica'&&e.origem_classificacao!=='automatica'||get('classificacao')==='manual'&&e.origem_classificacao==='automatica')return false;
    if(truth('divergencias')&&!e.divergencia||truth('multiplos_tipos')&&e.tipos.length<2)return false;
    if(get('local')&&!normalize(e.cidade+' '+e.uf).includes(normalize(get('local'))))return false;
    const q=normalize(get('q')),doc=digits(get('q'));
    return !get('q')||!!(q&&normalize([e.razao,e.nome,e.ie,e.cidade,e.uf,...e.tipos,...e.categorias.map(c=>c.nome),e.grupo?.nome||'',...(e.grupo?.aliases||[])].join(' ')).includes(q))||!!(doc&&digits(e.cnpj).includes(doc));
  });
  const sorters={alfabetica:e=>normalize(e.razao||e.nome),cnpj:e=>digits(e.cnpj),tipo:e=>e.tipos.join(','),categoria:e=>normalize(e.categorias[0]?.nome||'ZZZ'),grupo:e=>normalize(e.grupo?.nome||'ZZZ'),cidade:e=>normalize(e.cidade+' '+e.uf)};
  const sorter=sorters[get('ordenar')]||sorters.alfabetica;return matches.sort((a,b)=>sorter(a).localeCompare(sorter(b)));
}
export async function catalogView(repo,params){
  const keys=['CLIENTES','TRANSPORTADORA','GNFEENTRADA','SICNOVO_FORNECEDORES','classification'];
  const [customers,carriers,incoming,manual,config]=await Promise.all(keys.map(k=>repo.data(k)));
  const sources=sourceCatalogs(customers,carriers,incoming,manual),entities=buildEntities(sources,config);
  const rows=filterEntities(entities,params);
  return {cadastros:rows,categorias:config.categorias,grupos:config.grupos,tipos:['cliente','fornecedor','transportadora'],
    resumo:catalogSummary(entities,config),resumo_filtrado:catalogSummary(rows,config),sources,config};
}
export async function notesView(repo,kind,params=new URLSearchParams()){
  if(!['entrada','saida'].includes(kind))throw new AppError(400,'INVALID_TYPE','Tipo de nota inválido.');
  const table=kind==='entrada'?'GNFEENTRADA':'GNFE';
  const [original,types]=await Promise.all([repo.data(table),repo.data('columnTypes')]);
  const rows=[...original];
  if(kind==='saida')for(const draft of (await repo.data('webDrafts')).filter(d=>d.status==='RASCUNHO'&&!d.onlyHomologation))rows.push({id_nfe:draft.id,numnfe:draft.label,serie:draft.serie||'001',
    nomecli:draft.dest.nome,cnpj:draft.dest.cnpj,dtaemi:draft.updatedAt,valortot:draft.itens.reduce((sum,i)=>sum+i.quantidade*i.vlr_unit,0),naturezaop:draft.natureza,cfop:draft.cfop,situacao:'',chave:'',protocolo:''});
  return rows.map(r=>({id:r.id_nfe,numero:r.numnfe,serie:r.serie,cliente:r.nomecli,cnpj:r.cnpj,data:dateBR(r.dtaemi),dataISO:text(r.dtaemi).slice(0,10),
    valor:amount(types,table,'valortot',r.valortot),natureza:r.naturezaop,cfop:r.cfop,status:status(r,kind),chave:r.chave,protocolo:r.protocolo,raw:r}))
    .filter(n=>(!params.get('q')||normalize([n.numero,n.cliente,n.cnpj,n.chave].join(' ')).includes(normalize(params.get('q'))))&&
      (!params.get('status')||n.status===params.get('status'))&&(!params.get('natureza')||n.natureza===params.get('natureza'))&&
      (!params.get('de')||n.dataISO>=params.get('de'))&&(!params.get('ate')||n.dataISO<=params.get('ate')))
    .sort((a,b)=>Number(b.id)-Number(a.id));
}
export function companyConfig(row){const mapping={fantasia:'nome',razao:'razao',ie:'ie',cnpj:'cnpj',im:'im',crt:'crt',cnae:'cnae',endereco:'enderemi',bairro:'bairroemi',cidade:'cidade',cep:'cep',telefone:'tel',email:'email',contato:'contato',codmun:'codmun',uf:'estado',serie:'serienfe'};
  return {...Object.fromEntries(Object.entries(mapping).map(([target,source])=>[target,row?.[source]??''])),empresa_id:'rhcs',numero_atual:Number(row?.numnf||0),proxima_nfe:Number(row?.numnf||0)+1};}

