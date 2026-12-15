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
      if(/BACKUP_FISCAL_BUSY/.test(error.message||''))throw new AppError(409,'BACKUP_BUSY','Há uma operação fiscal em processamento. Aguarde sua conclusão e tente o backup novamente.');
      if(/BACKUP_BUSY/.test(error.message||''))throw new AppError(409,'BACKUP_BUSY','Já existe um backup sendo preparado. Aguarde sua conclusão; preparos interrompidos são liberados após 30 minutos.');
      if(error.message==='FISCAL_SOURCE_CHANGED')throw new AppError(409,'FISCAL_SOURCE_CHANGED','O rascunho e os dados assinados estão diferentes. O envio foi bloqueado. Reabra o mesmo rascunho e confira os itens, o transporte e os pesos.');
      if(error.message==='FISCAL_SOURCE_MISSING')throw new AppError(409,'FISCAL_SOURCE_MISSING','O rascunho não está mais disponível. Atualize a lista e consulte a situação da emissão.');
      if(error.message==='FISCAL_DRAFT_RESERVED')throw new AppError(409,'FISCAL_DRAFT_RESERVED','Exclusão bloqueada. Já existe uma reserva de NF-e em produção para este rascunho.');
      if(/REVISION_CONFLICT|REQUEST_CONFLICT|FISCAL_LOCKED/.test(error.message||''))throw new AppError(409,'REVISION_CONFLICT','A operação foi atualizada ou já está em processamento. Consulte a situação antes de reenviar.');
      throw new AppError(503,'RHCS_STORAGE','O armazenamento do OLV Fiscal RHCS não respondeu (HTTP '+response.status+' / '+String(error.code||'SEM_CODIGO').replace(/[^A-Z0-9_]/g,'').slice(0,30)+').');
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
  async fiscalImportHistory(body){return (await this.request('/rest/v1/rpc/olv_rhcs_fiscal_history_import',{method:'POST',body:JSON.stringify(body)})).json();}
  async fiscalReserve(body){return (await this.request('/rest/v1/rpc/olv_rhcs_fiscal_reserve',{method:'POST',body:JSON.stringify(body)})).json();}
  async fiscalUpdate(doc,patch,actor){return (await this.request('/rest/v1/rpc/olv_rhcs_fiscal_update',{method:'POST',body:JSON.stringify({p_id:doc.id,p_version:doc.version,p_patch:patch,p_actor:actor})})).json();}
  async fiscalGet(id){if(!/^[0-9a-f-]{36}$/i.test(id))throw new AppError(400,'FISCAL_ID','Documento inválido.');const [doc]=await (await this.request('/rest/v1/olv_rhcs_fiscal_documents?id=eq.'+id+'&select=*')).json();if(!doc)throw new AppError(404,'FISCAL_NOT_FOUND','Documento fiscal não encontrado.');return doc;}
  async fiscalByKey(key){if(!/^\d{44}$/.test(key))throw new AppError(400,'FISCAL_KEY','Chave inválida.');return (await (await this.request('/rest/v1/olv_rhcs_fiscal_documents?kind=eq.NFE&environment=eq.1&access_key=eq.'+key+'&select=id&limit=1')).json())[0]||null;}
  async fiscalNFeBySource(id,environment){
    if(!/^[1-9]\d{0,15}$/.test(String(id))||![1,2].includes(environment))throw new AppError(400,'DRAFT_ID','Rascunho ou ambiente inválido.');
    const path='/rest/v1/olv_rhcs_fiscal_documents?kind=eq.NFE&environment=eq.'+environment+'&source_id=eq.'+id+
      '&select=id,kind,environment,series,number,source_id,status,access_key,authorized_key,protocol,receipt,last_error,created_at,updated_at&limit=1';
    return (await (await this.request(path)).json())[0]||null;
  }
  async fiscalDraftLinks(ids){
    const links=[];
    if(!ids.every(id=>Number.isSafeInteger(id)&&id>0))throw new AppError(400,'DRAFT_ID','Identificação do rascunho inválida.');
    for(let offset=0;offset<ids.length;offset+=100){
      const path='/rest/v1/olv_rhcs_fiscal_documents?kind=eq.NFE&environment=eq.1&select=source_id,number,series,status&source_id=in.('+ids.slice(offset,offset+100).join(',')+')';
      links.push(...await (await this.request(path)).json());
    }
    return links;
  }
  async fiscalCounters(){return (await this.request('/rest/v1/olv_rhcs_fiscal_sequences?environment=eq.1&select=kind,series,next_number')).json();}
  async fiscalActionReserve(body){return (await this.request('/rest/v1/rpc/olv_rhcs_fiscal_action_reserve',{method:'POST',body:JSON.stringify(body)})).json();}
  async fiscalActionUpdate(event,patch,actor){return (await this.request('/rest/v1/rpc/olv_rhcs_fiscal_action_update',{method:'POST',body:JSON.stringify({p_id:event.id,p_version:event.version,p_patch:patch,p_actor:actor})})).json();}
  async fiscalActionGet(id){if(!/^[0-9a-f-]{36}$/i.test(id))throw new AppError(400,'EVENT_ID','Evento inválido.');const [event]=await (await this.request('/rest/v1/olv_rhcs_fiscal_actions?id=eq.'+id+'&select=*')).json();if(!event)throw new AppError(404,'EVENT_NOT_FOUND','Evento não encontrado.');return event;}
  async fiscalActions(id){if(!/^[0-9a-f-]{36}$/i.test(id))throw new AppError(400,'EVENT_ID','Documento inválido.');return (await this.request('/rest/v1/olv_rhcs_fiscal_actions?document_id=eq.'+id+'&select=*&order=created_at.desc')).json();}
  async fiscalList(){return (await this.request('/rest/v1/olv_rhcs_fiscal_documents?select=id,kind,environment,series,number,source_id,status,access_key,authorized_key,protocol,last_error,created_at,updated_at&order=created_at.desc&limit=500')).json();}
  async fiscalProof(kind){if(!['NFE','NFSE'].includes(kind))throw new AppError(400,'FISCAL_KIND','Documento inválido.');return (await (await this.request('/rest/v1/olv_rhcs_fiscal_documents?kind=eq.'+kind+'&environment=eq.2&status=in.(AUTORIZADO,CANCELADO)&select=id&limit=1')).json())[0]||null;}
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
  async putHistoryFile(key,bytes,type){
    if(!/^history\/[0-9a-f]{64}\.(xml|pdf)$/.test(key))throw new AppError(400,'DOCUMENT','Documento inválido.');
    const response=await this.fetcher(this.url+'/storage/v1/object/'+RHCS_BUCKET+'/'+key,{method:'POST',headers:{Authorization:'Bearer '+this.key,apikey:this.key,'Content-Type':type,'x-upsert':'false'},body:bytes,signal:AbortSignal.timeout(60000)});
    if(response.ok)return;const detail=await response.json().catch(()=>({}));if(response.status===409||String(detail.statusCode)==='409'||/already exists|duplicate/i.test(detail.message||detail.error||''))return;
    throw new AppError(503,'STORAGE','Não foi possível copiar um documento do histórico.');
  }
}

