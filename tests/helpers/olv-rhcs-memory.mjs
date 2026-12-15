import { AppError } from '../../olv-fiscal/domain.mjs';
export const admin={authenticated:true,administrator:true,apps:['olv-fiscal'],companies:['RHCS'],actions:[],userType:'INTERNO',user:{email:'operador@example.test',name:'Operador de teste'}};
export const context=()=>({actor:admin.user.email,requestId:crypto.randomUUID(),fingerprint:'f'.repeat(64),action:'test',now:new Date().toISOString(),ctx:admin});
export const seed=()=>({DADOSEMPRESA:[{nome:'RH Comércio TESTE',razao:'Empresa fictícia de teste',cnpj:'11222333000181',codmun:'3159605',estado:'MG'}],
  CLIENTES:[{id_clientes:1,nome:'Cliente teste',cgc:'04252011000110',estado:'SP'}],TRANSPORTADORA:[],SICNOVO_FORNECEDORES:[],NATUREZAOP:[{id_natuop:1,natuop:'Devolução',cfop:'5916'}],
  GNFEENTRADA:[{id_nfe:1,numnfe:'123/001',nomecli:'Cliente teste',cnpj:'04252011000110',c7:'04252011000110',chave:'3'.repeat(44),situacao:'Autorizada',valortot:'1.234,56'}],GNFE:[],
  PRODUTOSNFEENTRADA:[{id_prodnfe:1,numnfe:'123/001',p0:'ABC',p1:'ABC - Peça',p4:'UN',p5:'10',p6:'12,50',p7:'125,00',ncm:'85177900'}],PRODUTOSNFE:[],
  SICNOVO_DEVITENS:[{id_prodnfe:1,numnfe_entrada:'123/001',qtde:'2'}],SICNOVO_CLIENTETRANSP:[],SICNOVO_ROMANEIOS:[],SICNOVO_RASCUNHOITENS:[],SICNOVO_NFE_EVENTOS:[],
  classification:{categorias:[],grupos:[],classificacoes:{rhcs:{}}},controls:{ajustes_saldo_devolucao:[]},columnTypes:{},webDrafts:[],serviceDrafts:[],settings:{environment:'homologacao',company:'RHCS'},entities:[],documentIndex:[],metadata:{exportedAt:'2026-12-05T00:00:00Z'}});
export class MemoryRepository{
  constructor(data=seed()){this.rows=new Map(Object.entries(data).map(([key,data])=>[key,{key,data:structuredClone(data),revision:0}]));this.audit=new Map();this.files=new Map();}
  async get(key){const row=this.rows.get(key);if(!row)throw Error('Missing '+key);return structuredClone(row);}
  async data(key){if(!this.rows.has(key))throw Error('Missing '+key);return this.rows.get(key).data;}
  async fiscalDraftLinks(ids){return (this.links||[]).filter(link=>ids.includes(Number(link.source_id)));}
  async replay(ctx){const old=this.audit.get(ctx.requestId);if(!old)return undefined;if(old.actor!==ctx.actor||old.fingerprint!==ctx.fingerprint)throw new AppError(409,'REQUEST_CONFLICT','Replay conflict');return structuredClone(old.result);}
  async commit(changes,ctx){const previous=await this.replay(ctx);if(previous!==undefined)return previous;
    for(const change of changes)if(this.rows.get(change.key).revision!==change.revision)throw new AppError(409,'REVISION_CONFLICT','Revision conflict');
    for(const change of changes){if(Object.hasOwn(change,'data'))this.rows.set(change.key,{key:change.key,data:structuredClone(change.data),revision:change.revision+1});else if(Object.hasOwn(change,'append'))this.rows.set(change.key,{key:change.key,data:[...this.rows.get(change.key).data,...structuredClone(change.append)],revision:change.revision+1});}
    this.audit.set(ctx.requestId,structuredClone(ctx));return structuredClone(ctx.result);
  }
  async putFile(key,bytes,type){this.files.set(key,{bytes,type});return new Response('{}');}
  async file(key){const file=this.files.get(key);return file?new Response(file.bytes,{headers:{'Content-Type':file.type}}):new Response('',{status:404});}
  async request(path,options){if(path.endsWith('cert_get'))return Response.json(JSON.parse(options.body).p_metadata_only?this.cert?.metadata||null:this.cert||null);if(path.endsWith('cert_set')){this.cert=JSON.parse(options.body).p_value;return Response.json(this.cert.metadata);}throw Error('Unexpected internal RPC');}
}
export const draftInput=(quantity=3)=>({natureza:'Devolução',cfop:'5916',dest:{nome:'Cliente teste',cnpj:'04252011000110'},itens:[{id:1,numnfe_entrada:'123/001',codigo:'ABC',descricao:'ABC - Peça',unidade:'UN',ncm:'85177900',quantidade:quantity,vlr_unit:12.5}],referencias:['3'.repeat(44)]});

