import { AppError } from './domain.mjs';
export const RHCS_BUCKET = 'olv-rhcs-hml';
const KEYS = new Set(['DADOSEMPRESA','CLIENTES','TRANSPORTADORA','NATUREZAOP','GNFEENTRADA',
  'PRODUTOSNFEENTRADA','GNFE','PRODUTOSNFE','SICNOVO_FORNECEDORES','SICNOVO_CLIENTETRANSP',
  'SICNOVO_DEVITENS','SICNOVO_ROMANEIOS','SICNOVO_RASCUNHOITENS','SICNOVO_NFE_EVENTOS',
  'classification','metadata','columnTypes','controls','entities','documentIndex','webDrafts','serviceDrafts','settings']);
export class RhcsRepository {
  constructor(url,key,fetcher=fetch){this.url=url;this.key=key;this.fetcher=fetcher;this.cache=new Map();this.pending=new Map();}
  async request(path,options={}){
    const response=await this.fetcher(this.url+path,{...options,headers:{Authorization:'Bearer '+this.key,
      apikey:this.key,'Content-Type':'application/json',...options.headers},signal:AbortSignal.timeout(60000)});
    if(!response.ok){
      const error=await response.json().catch(()=>({}));
      if(/REVISION_CONFLICT|REQUEST_CONFLICT/.test(error.message||''))throw new AppError(409,'REVISION_CONFLICT','Outra pessoa atualizou estes dados. Recarregue antes de salvar.');
      throw new AppError(503,'RHCS_STORAGE','O armazenamento do OLV Fiscal RHCS não respondeu.');
    }
    return response;
  }
  async get(key,{fresh=false}={}){
    if(!KEYS.has(key))throw new AppError(400,'INVALID_COLLECTION','Coleção inválida.');
    const cached=this.cache.get(key);if(!fresh&&cached&&Date.now()-cached.time<10000)return cached.value;
    if(this.pending.has(key))return this.pending.get(key);
    const promise=(async()=>{
      const response=await this.request('/rest/v1/olv_rhcs_hml_collections?key=eq.'+key+'&select=key,data,revision');
      const [value]=await response.json();
      if(!value)throw new AppError(409,'MIGRATION_NOT_READY','A cópia da RH Comércio ainda está sendo preparada.');
      this.cache.set(key,{time:Date.now(),value});return value;
    })();
    this.pending.set(key,promise);try{return await promise;}finally{this.pending.delete(key);}
  }
  async data(key){return (await this.get(key)).data;}
  async replay({requestId,actor,fingerprint}){
    const response=await this.request('/rest/v1/olv_rhcs_hml_audit?request_id=eq.'+encodeURIComponent(requestId)+'&select=actor,fingerprint,result');
    const [previous]=await response.json();if(!previous)return undefined;
    if(previous.actor!==actor||previous.fingerprint!==fingerprint)throw new AppError(409,'REQUEST_CONFLICT','Identificador de operação já usado.');
    return previous.result;
  }
  async commit(changes,{actor,requestId,fingerprint,action,result}){
    const response=await this.request('/rest/v1/rpc/olv_rhcs_hml_commit',{method:'POST',body:JSON.stringify({
      p_changes:changes,p_actor:actor,p_request_id:requestId,p_fingerprint:fingerprint,p_action:action,p_result:result,
    })});
    for(const item of changes)this.cache.delete(item.key);
    return (await response.json()).result;
  }
  async file(objectKey){
    if(!/^history\/[0-9a-f]{64}\.(xml|pdf)$/.test(objectKey)&&!/^test\/[0-9a-f-]+\.(xml|pdf|json)$/.test(objectKey))
      throw new AppError(400,'INVALID_DOCUMENT','Documento inválido.');
    return this.request('/storage/v1/object/authenticated/'+RHCS_BUCKET+'/'+objectKey,{headers:{'Content-Type':'application/octet-stream'}});
  }
  async putFile(objectKey,bytes,contentType){
    if(!/^test\/[0-9a-f-]+\.(xml|pdf|json)$/.test(objectKey))throw new AppError(400,'INVALID_DOCUMENT','Documento inválido.');
    return this.request('/storage/v1/object/'+RHCS_BUCKET+'/'+objectKey,{method:'POST',headers:{'Content-Type':contentType,'x-upsert':'false'},body:bytes});
  }
}
