import { nextNFe } from './fiscal-numbering.mjs';
import {completeReturnDraft} from './fiscal-draft.mjs';
import {AppError,allowed,requireAccess}from'./domain.mjs';import{digits,text}from'./rhcs-model.mjs';
import{certificateMetadata,certificateValue}from'./rhcs-certificate.mjs';import{transaction,validateReturn}from'./rhcs-write.mjs';
import{buildNFe,buildDPS,signFiscalXML,companyFiscal}from'./fiscal-xml.mjs';
const sha=async value=>Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(value))),b=>b.toString(16).padStart(2,'0')).join('');
const fail=message=>{throw new AppError(400,'FISCAL_VALIDATION',message);};
const canEmit=ctx=>allowed(ctx,'RHCS','emitir');
export const FISCAL_PRODUCTION_READY=true;
const configDefault=()=>({productionEnabled:false,reviewed:false,defaultEnvironment:'2',NFE:{series:1,start:1},NFSE:{series:100,start:1}});
export const fiscalSummary=doc=>Object.fromEntries(['id','kind','environment','series','number','source_id','status','access_key','authorized_key','protocol','receipt','last_error','created_at','updated_at'].map(k=>[k,doc[k]??null]));
const patchFields=result=>Object.fromEntries(Object.entries(result).filter(([k])=>['status','protocol','receipt','response_xml','last_error','authorized_key'].includes(k)));
function issuerDate(value){return new Date(Date.parse(value)-3*3600000).toISOString().slice(0,19)+'-03:00';}
export function createFiscalService({SignedXml,wire,pdfGenerator,migrateDocuments,fiscalActions,fiscalHistory,nfseTransportReady=async()=>true,productionReady=FISCAL_PRODUCTION_READY}){
 const getConfig=async repo=>({...configDefault(),...(await repo.data('settings')).fiscal});
 const getPayload=async(repo,body)=>{
  const kind=body.kind;if(!['NFE','NFSE'].includes(kind))fail('Escolha NF-e ou NFS-e.');
  const rows=await repo.data(kind==='NFE'?'webDrafts':'serviceDrafts'),source=rows.find(d=>String(d.id)===String(body.source_id)&&d.status!=='EXCLUIDO');
  if(!source)fail('Salve o rascunho antes de emitir.');
  const payload=kind==='NFE'&&source.type!=='VENDA'?completeReturnDraft(source,await repo.data('GNFEENTRADA')):structuredClone(source);delete payload.updatedAt;delete payload.actor;delete payload.token;delete payload.createdAt;delete payload.expiresAt;
  if(kind==='NFE')payload.fiscal=body.fiscal||source.fiscal||{csosn:'400',pisCst:source.cfop?.startsWith('5')?'01':'99',cofinsCst:source.cfop?.startsWith('5')?'01':'99',pisRate:0,cofinsRate:0,ipiCst:'53'};
  if(kind==='NFE'&&source.type==='VENDA'&&!body.fiscal&&!source.fiscal)fail('Revise a tributação da venda antes de emitir.');
  return {kind,payload};
 };
 const credential=async(repo,issuer)=>{const cert=await certificateValue(repo);if(cert.metadata.cnpj!==digits(issuer.cnpj))throw new AppError(403,'FISCAL_COMPANY','O A1 não corresponde ao emitente.');return cert;};
 const build=(kind,args)=>kind==='NFE'?buildNFe({...args,tax:args.payload.fiscal}):buildDPS(args);
 const prepare=async(repo,body,context)=>{
  requireAccess(context.ctx,'RHCS','emitir');const {kind,payload}=await getPayload(repo,body),config=await getConfig(repo),environment=Number(body.environment||2);
  if(![1,2].includes(environment))fail('Ambiente inválido.');
  if(kind==='NFSE'&&!await nfseTransportReady())throw new AppError(423,'NFSE_TRANSPORT_REQUIRED','A conexão de NFS-e Nacional ainda está em configuração.');
  const issuer=(await repo.data('DADOSEMPRESA'))[0];
  if(environment===1&&payload.onlyHomologation)fail('Este rascunho foi criado exclusivamente para homologação. Crie uma nota com os dados reais da operação.');
  if(environment===1){if(!productionReady||!config.productionEnabled||!config.reviewed)throw new AppError(423,'PRODUCTION_DISABLED','Conclua a configuração de produção e a conferência fiscal.');
   if(!await repo.fiscalProof(kind))throw new AppError(423,'HOMOLOGATION_REQUIRED','Autorize primeiro uma '+kind+' em homologação neste portal.');
  }
  if(environment===1&&kind==='NFE'&&payload.type!=='VENDA'){const keys=['webDrafts','GNFEENTRADA','PRODUTOSNFEENTRADA','SICNOVO_DEVITENS','controls','columnTypes'];const rows=await Promise.all(keys.map(async key=>[key,await repo.data(key)]));await validateReturn(Object.fromEntries(rows),payload,Number(body.source_id));}
  const series=environment===2?(kind==='NFE'?889:100):Number(config[kind].series);let start=environment===2?1:Number(config[kind].start||1);
  if(environment===1&&kind==='NFE'){const numbering=await nextNFe(repo);if(start<numbering.proxima_nfe)start=numbering.proxima_nfe;}
  const cert=await credential(repo,issuer),now=new Date().toISOString();
  build(kind,{issuer,payload,number:1,series,environment,cnf:12345678,issuedAt:issuerDate(now)});
  const packet={issuer,payload,...(kind==='NFSE'?{xmlVersion:environment===2?'1.02':'1.01'}:{xmlVersion:'RTC-2026-12-14-3'})};
  let doc=await repo.fiscalReserve({p_kind:kind,p_environment:environment,p_series:series,p_source_id:String(body.source_id),p_payload:packet,p_payload_hash:await sha(JSON.stringify(packet)),p_actor:context.actor,p_start:start});
  if(doc.status==='PREPARADO'){
   const built=build(kind,{issuer:doc.payload.issuer,payload:doc.payload.payload,number:doc.number,series:doc.series,environment:doc.environment,cnf:doc.cnf,issuedAt:issuerDate(doc.issued_at)});
   const signed=signFiscalXML(SignedXml,built.xml,cert,kind==='NFE'?'infNFe':'infDPS');
   doc=await repo.fiscalUpdate(doc,{status:'ASSINADO',signed_xml:signed,access_key:built.key,last_error:null},context.actor);
  }return {doc,cert};
 };
 const settle=async(repo,doc,patch,actor)=>{
  try{return await repo.fiscalUpdate(doc,{...patchFields(patch),lease_until:null,lease_token:null},actor);}
  catch(error){if(error.status!==409)throw error;const current=await repo.fiscalGet(doc.id);if(['AUTORIZADO','CANCELADO'].includes(current.status))return current;
   if(current.lease_token&&current.lease_token!==doc.lease_token)throw error;return repo.fiscalUpdate(current,{...patchFields(patch),lease_until:null,lease_token:null},actor);}
 };
 const query=async(repo,doc,cert,actor)=>{
  if(['AUTORIZADO','CANCELADO'].includes(doc.status))return doc;
  if(doc.status==='ENVIANDO'&&Date.parse(doc.lease_until)>Date.now())return doc;
  if(!doc.signed_xml||!doc.access_key)fail('Documento ainda não foi assinado.');
  const result=doc.kind==='NFE'?await wire.queryNFe(cert,doc):await wire.queryNFSe(cert,doc);return settle(repo,doc,result,actor);
 };
 const emit=async(repo,body,context)=>{
  let {doc,cert}=await prepare(repo,body,context);
  if(['AUTORIZADO','CANCELADO'].includes(doc.status))return fiscalSummary(doc);
  if(['INCERTO','PROCESSANDO','ENVIANDO'].includes(doc.status))return fiscalSummary(await query(repo,doc,cert,context.actor));
  if(doc.status==='REJEITADO')doc=await repo.fiscalUpdate(doc,{status:'ASSINADO',last_error:null},context.actor);
  doc=await repo.fiscalUpdate(doc,{status:'ENVIANDO',lease_token:crypto.randomUUID(),lease_until:new Date(Date.now()+70000).toISOString()},context.actor);
  let result;try{result=doc.kind==='NFE'?await wire.sendNFe(cert,doc):await wire.sendNFSe(cert,doc);}
  catch(error){result={status:'INCERTO',last_error:{code:error.code||'FISCAL_CONNECTION',message:error instanceof AppError?error.message:'Não foi possível confirmar a resposta fiscal. Consulte antes de reenviar.'}};}
  return fiscalSummary(await settle(repo,doc,result,context.actor));
 };
 const read=async(repo,path,params,ctx)=>{
  const eventResult=await fiscalActions?.read(repo,path,params,ctx);if(eventResult!==undefined)return eventResult;
  if(path==='/api/fiscal/config'){const [config,cert,nfeProof,nfseProof]=await Promise.all([getConfig(repo),certificateMetadata(repo),repo.fiscalProof('NFE'),repo.fiscalProof('NFSE')]);
   const counters=await repo.fiscalCounters?.()||[];return {config,certificate:cert,canEmit:canEmit(ctx),administrator:ctx.administrator,productionReady,nfseTransportReady:await nfseTransportReady(),nextNumbers:Object.fromEntries(['NFE','NFSE'].map(kind=>[kind,counters.find(c=>c.kind===kind&&Number(c.series)===Number(config[kind].series))?.next_number||config[kind].start])),homologation:{NFE:!!nfeProof,NFSE:!!nfseProof}};
  }
  const byDraft=path.match(/^\/api\/fiscal\/nfe\/rascunho\/(\d+)$/);
  if(byDraft){
   requireAccess(ctx,'RHCS','visualizar');
   const environment=Number(params.get('ambiente'));
   if(![1,2].includes(environment))fail('Informe o ambiente da emissão.');
   const doc=await repo.fiscalNFeBySource(byDraft[1],environment);
   return {documento:doc?fiscalSummary(doc):null};
  }
  if(path==='/api/fiscal/documentos')return {documentos:await repo.fiscalList()};
  if(path==='/api/fiscal/parametros-nfse'){
   if(!ctx.administrator)throw new AppError(403,'FORBIDDEN','Somente o administrador pode testar a parametrização fiscal.');
   const issuer=(await repo.data('DADOSEMPRESA'))[0];return wire.nfseParameters(await credential(repo,issuer),Number(params.get('ambiente')||2),String(issuer.codmun),params.get('servico')||null);
  }
  const download=path.match(/^\/api\/fiscal\/documentos\/([0-9a-f-]{36})\/(xml|pdf)$/i);
  if(download){const doc=await repo.fiscalGet(download[1]),name=(doc.kind==='NFE'?'NFE':'NFSE')+'_'+(doc.environment===2?'HML_':'')+doc.number;
   if(download[2]==='xml'){const xml=doc.response_xml||doc.signed_xml;if(!xml)throw new AppError(409,'FISCAL_NOT_READY','XML ainda não disponível.');return new Response(xml,{headers:{'Content-Type':'application/xml','Content-Disposition':'attachment; filename="'+name+'.xml"'}});}
   return new Response(await pdfGenerator(doc),{headers:{'Content-Type':'application/pdf','Content-Disposition':'attachment; filename="'+name+'.pdf"'}});
  }
 };
 const write=async(repo,path,req,bytes,context)=>{
  if(!path.startsWith('/api/fiscal/'))return undefined;
  const historyResult=await fiscalHistory?.(repo,path,req,bytes,context);if(historyResult!==undefined)return historyResult;
  const eventResult=await fiscalActions?.write(repo,path,req,bytes,context);if(eventResult!==undefined)return eventResult;
  if(path==='/api/fiscal/migracao/documentos')return migrateDocuments(repo,bytes,context);
  let body;try{body=JSON.parse(new TextDecoder().decode(bytes)||'{}');}catch{throw new AppError(400,'JSON','Dados fiscais inválidos.');}
  if(path==='/api/fiscal/config'){
   if(!context.ctx.administrator)throw new AppError(403,'FORBIDDEN','Somente o administrador pode configurar a emissão.');
   const next={...configDefault(),...body,reviewed:body.reviewed===true,productionEnabled:body.productionEnabled===true};
   const issuer=(await repo.data('DADOSEMPRESA'))[0];
   for(const kind of ['NFE','NFSE']){const cfg=next[kind];if(!cfg||!Number.isInteger(Number(cfg.series))||!Number.isSafeInteger(Number(cfg.start))||Number(cfg.start)<1||Number(cfg.series)<(kind==='NFE'?0:1)||Number(cfg.series)>(kind==='NFE'?889:49999))fail('Série ou número inicial inválidos.');next[kind]={series:Number(cfg.series),start:Number(cfg.start)};}
   const numbering=await nextNFe({data:async key=>key==='settings'?{fiscal:next}:repo.data(key),fiscalCounters:()=>repo.fiscalCounters?.()||[]});if(next.NFE.start<numbering.proxima_nfe)fail('O próximo número disponível nesta série é '+numbering.proxima_nfe+'.');
   if(next.productionEnabled&&!next.reviewed)fail('Confirme a revisão das séries, numeração e regras fiscais antes de habilitar a produção.');
   if(next.productionEnabled&&!productionReady)throw new AppError(423,'PRODUCTION_DISABLED','A conferência técnica final da emissão em produção está em andamento.');
   if(next.productionEnabled&&!await repo.fiscalProof('NFE')&&!await repo.fiscalProof('NFSE'))fail('Conclua uma emissão autorizada em homologação antes de habilitar a produção.');
   return transaction(repo,['settings'],data=>{data.settings.fiscal={...next,updatedAt:context.now,updatedBy:context.actor};return {ok:true,config:data.settings.fiscal};},context);
  }
  requireAccess(context.ctx,'RHCS','emitir');
  if(path==='/api/fiscal/autoteste'){
   if(!context.ctx.administrator)throw new AppError(403,'FORBIDDEN','Somente o administrador pode executar a homologação inicial.');
   const kind=body.kind;if(!['NFE','NFSE'].includes(kind))fail('Escolha NF-e ou NFS-e.');
   const issuer=companyFiscal((await repo.data('DADOSEMPRESA'))[0]);
   const recipient=kind==='NFSE'?[...(await repo.data('GNFE'))].reverse().find(n=>digits(n.cnpj).length===14&&digits(n.cnpj)!==issuer.cnpj&&/autoriz/i.test(n.situacao||'')):null;if(kind==='NFSE'&&!recipient)fail('Cadastre um tomador de teste diferente da RH Comércio.');
   const key=kind==='NFE'?'webDrafts':'serviceDrafts',seedId=await sha(context.requestId+':homologation-seed');
   const stage={...context,requestId:seedId.slice(0,8)+'-'+seedId.slice(8,12)+'-4'+seedId.slice(13,16)+'-a'+seedId.slice(17,20)+'-'+seedId.slice(20,32),action:context.action+'/seed'};
   const source=await transaction(repo,[key],data=>{const id=kind==='NFE'?Math.max(2000000000,...data[key].map(d=>d.id))+1:context.requestId;
    const base={id,status:'RASCUNHO',onlyHomologation:true,createdAt:context.now,updatedAt:context.now,actor:context.actor};
    const draft=kind==='NFE'?{...base,type:'VENDA',token:crypto.randomUUID(),nnf:1,serie:'889',label:'AUTOTESTE-HML',natureza:'Saida para teste de homologacao',cfop:'5949',
     dest:{nome:issuer.name,cnpj:issuer.cnpj,ie:issuer.ie,endereco:issuer.address,numero:issuer.number,bairro:issuer.district,codmun:issuer.municipality,cidade:issuer.city,uf:issuer.uf,cep:issuer.zip},
     itens:[{id:1,codigo:'TESTE',descricao:'ITEM FICTICIO PARA HOMOLOGACAO SEM VALOR FISCAL',ncm:'85177900',unidade:'UN',quantidade:1,vlr_unit:1,vlr_total:1}],referencias:[],fiscal:{csosn:'102',pisCst:'99',cofinsCst:'99',pisRate:0,cofinsRate:0,ipiCst:'53',paymentCode:'90',rtc:{cst:'410',cClassTrib:'410999',reviewed:true,nonOnerousConfirmed:true}}}:
     {...base,destinatario:'NFSE EMITIDA EM AMBIENTE DE HOMOLOGACAO - SEM VALOR FISCAL',documento:digits(recipient.cnpj),descricao:'TESTE DE INTEGRACAO EM HOMOLOGACAO - SEM VALOR FISCAL',codigoServico:body.codigoServico||'140101',valor:1,percentualSimples:6,regimeApuracao:'1',retencaoISS:'1'};
    data[key].push(draft);return {id};
   },stage);
   if(body.previewOnly===true)return {id:source.id,kind,onlyHomologation:true};
   return emit(repo,{kind,source_id:source.id,environment:2},context);
  }
  if(path==='/api/fiscal/emitir'){
   // A repeated request after authorization must never reserve, sign or transmit again.
   if(body.kind==='NFE'&&Number(body.environment)===1){
    const existing=await repo.fiscalNFeBySource(body.source_id,1);
    if(existing&&['AUTORIZADO','CANCELADO'].includes(existing.status))return fiscalSummary(existing);
   }
   return emit(repo,body,context);
  }
  const rejectedRetry=path.match(/^\/api\/fiscal\/documentos\/([0-9a-f-]{36})\/revalidar$/i);
  if(rejectedRetry){const doc=await repo.fiscalGet(rejectedRetry[1]);if(doc.status!=='REJEITADO')throw new AppError(409,'FISCAL_RETRY','A revalidação se aplica somente a documento rejeitado pelo Fisco.');if(doc.environment===1&&body.confirmar!==true)fail('Confirme a transmissão da nota real após a correção.');return emit(repo,{kind:doc.kind,source_id:doc.source_id,environment:doc.environment},context);}
  if(path==='/api/fiscal/validar'){const {kind,payload}=await getPayload(repo,body),issuer=(await repo.data('DADOSEMPRESA'))[0];build(kind,{issuer,payload,number:1,series:kind==='NFE'?889:100,environment:2,cnf:12345678,issuedAt:issuerDate(new Date().toISOString())});return {ok:true};}
  const consultation=path.match(/^\/api\/fiscal\/documentos\/([0-9a-f-]{36})\/consultar$/i);
  if(consultation){const doc=await repo.fiscalGet(consultation[1]);return fiscalSummary(await query(repo,doc,await credential(repo,doc.payload.issuer),context.actor));}
  const resend=path.match(/^\/api\/fiscal\/documentos\/([0-9a-f-]{36})\/reenviar$/i);
  if(resend){let doc=await repo.fiscalGet(resend[1]);if(!body.confirmar||doc.status!=='INCERTO'||!['217','DPS_NAO_LOCALIZADA'].includes(doc.last_error?.code)||Date.now()-Date.parse(doc.created_at)<30000)fail('Consulte o Fisco e aguarde a confirmação de que o documento não foi localizado antes de reenviar o mesmo XML.');
   const cert=await credential(repo,doc.payload.issuer);doc=await repo.fiscalUpdate(doc,{status:'ASSINADO'},context.actor);doc=await repo.fiscalUpdate(doc,{status:'ENVIANDO',lease_token:crypto.randomUUID(),lease_until:new Date(Date.now()+70000).toISOString()},context.actor);
   let result;try{result=doc.kind==='NFE'?await wire.sendNFe(cert,doc):await wire.sendNFSe(cert,doc);}catch(error){result={status:'INCERTO',last_error:{code:error.code||'FISCAL_CONNECTION',message:error.message}};}return fiscalSummary(await settle(repo,doc,result,context.actor));
  }
  return undefined;
 };
 return {read,write,emit,query,prepare};
}
