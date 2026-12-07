import {AppError,allowed,requireAccess} from './domain.mjs';
import {digits} from './rhcs-model.mjs';import {certificateValue} from './rhcs-certificate.mjs';
import {NFE_NS,xmlEscape,signFiscalXML} from './fiscal-xml.mjs';import {findXML,stripDeclaration} from './fiscal-wire.mjs';
export const CCE_CONDITIONS='A Carta de Correção é disciplinada pelo § 1º-A do art. 7º do Convênio S/N, de 15 de dezembro de 1970 e pode ser utilizada para regularização de erro ocorrido na emissão de documento fiscal, desde que o erro não esteja relacionado com: I - as variáveis que determinam o valor do imposto tais como: base de cálculo, alíquota, diferença de preço, quantidade, valor da operação ou da prestação; II - a correção de dados cadastrais que implique mudança do remetente ou do destinatário; III - a data de emissão ou de saída.';
const tag=(name,value)=>'<'+name+'>'+xmlEscape(value)+'</'+name+'>';
const code=kind=>kind==='CCE'?'110110':'110111';
export const actionSummary=event=>Object.fromEntries(['id','document_id','kind','sequence','text','status','protocol','last_error','created_at','updated_at'].map(k=>[k,event[k]??null]));
export function buildFiscalAction(doc,event){
 if(doc.kind!=='NFE'||!/^\d{44}$/.test(doc.access_key)||!/^\d{10,20}$/.test(doc.protocol||''))throw new AppError(400,'FISCAL_ACTION','Documento sem autorização válida.');
 const text=String(event.text||'').trim();if(!['CCE','CANCELAMENTO'].includes(event.kind)||text.length<15||text.length>(event.kind==='CCE'?1000:255)||!Number.isInteger(event.sequence)||event.sequence<1||event.sequence>20)throw new AppError(400,'FISCAL_ACTION','Confira o tipo e o texto do evento (mínimo de 15 caracteres).');
 const kind=code(event.kind),date=new Date(Date.parse(event.created_at)-3*3600000).toISOString().slice(0,19)+'-03:00';
 const detail=tag('descEvento',event.kind==='CCE'?'Carta de Correcao':'Cancelamento')+(event.kind==='CCE'?tag('xCorrecao',text)+tag('xCondUso',CCE_CONDITIONS):tag('nProt',doc.protocol)+tag('xJust',text));
 return '<?xml version="1.0" encoding="UTF-8"?><evento xmlns="'+NFE_NS+'" versao="1.00"><infEvento Id="ID'+kind+doc.access_key+String(event.sequence).padStart(2,'0')+'">'+tag('cOrgao','31')+tag('tpAmb',doc.environment)+tag('CNPJ',digits(doc.payload.issuer.cnpj))+tag('chNFe',doc.access_key)+tag('dhEvento',date)+tag('tpEvento',kind)+tag('nSeqEvento',event.sequence)+tag('verEvento','1.00')+'<detEvento versao="1.00">'+detail+'</detEvento></infEvento></evento>';
}
const all=(node,name)=>{if(!node||typeof node!=='object')return [];const result=[];for(const [key,value]of Object.entries(node)){if(key===name)result.push(...(Array.isArray(value)?value:[value]));else if(Array.isArray(value))value.forEach(item=>result.push(...all(item,name)));else result.push(...all(value,name));}return result;};
export function createFiscalActions({SignedXml,wire,parseXML,buildXML,pdfGenerator}){
 const credentials=async(repo,doc)=>{const cert=await certificateValue(repo);if(cert.metadata.cnpj!==digits(doc.payload.issuer.cnpj))throw new AppError(403,'FISCAL_COMPANY','Certificado fora do escopo da RH Comércio.');return cert;};
 const normalize=(doc,event,ret)=>{const info=ret?.infEvento;if(!info)throw new AppError(503,'FISCAL_EVENT_RESPONSE','Resposta do evento não reconhecida.');const status=String(info.cStat),message=String(info.xMotivo||'');
  if(['135','155'].includes(status)){if(info.chNFe!==doc.access_key||String(info.tpAmb)!==String(doc.environment)||info.tpEvento!==code(event.kind)||Number(info.nSeqEvento)!==event.sequence||!/^\d{10,20}$/.test(info.nProt||''))throw new AppError(503,'FISCAL_EVENT_DOCUMENT','A resposta não corresponde ao evento enviado.');
   return {status:'AUTORIZADO',protocol:info.nProt,last_error:null,response_xml:'<?xml version="1.0" encoding="UTF-8"?><procEventoNFe xmlns="'+NFE_NS+'" versao="1.00">'+stripDeclaration(event.signed_xml)+buildXML({retEvento:{...ret,'@_xmlns':NFE_NS,'@_versao':'1.00'}})+'</procEventoNFe>'};}
  return {status:['108','109','128','136','573','656'].includes(status)?'INCERTO':'REJEITADO',last_error:{code:status,message}};
 };
 const query=async(repo,event,doc,cert,actor)=>{if(event.status==='AUTORIZADO')return event;if(event.status==='ENVIANDO'&&Date.parse(event.lease_until)>Date.now())return event;
  const r=await wire.soap(cert,doc.environment,'NFeConsultaProtocolo4','nfeConsultaNF','<consSitNFe xmlns="'+NFE_NS+'" versao="4.00">'+tag('tpAmb',doc.environment)+tag('xServ','CONSULTAR')+tag('chNFe',doc.access_key)+'</consSitNFe>');
  const match=all(r.parsed,'procEventoNFe').find(p=>p.retEvento?.infEvento?.tpEvento===code(event.kind)&&Number(p.retEvento.infEvento.nSeqEvento)===event.sequence);
  let patch={status:'INCERTO',last_error:{code:'EVENTO_NAO_LOCALIZADO',message:'O evento ainda não foi localizado. Consulte novamente antes de reenviar.'}};
  if(match){const det=match.evento?.infEvento?.detEvento;if((event.kind==='CCE'?det?.xCorrecao:det?.xJust)!==event.text)throw new AppError(409,'FISCAL_EVENT_DIVERGENT','Existe outro evento com esta sequência. O conteúdo precisa ser conferido.');patch=normalize(doc,event,match.retEvento);}
  return repo.fiscalActionUpdate(event,{...patch,lease_until:null},actor);
 };
 const send=async(repo,event,doc,cert,actor)=>{if(event.status==='AUTORIZADO')return event;if(['INCERTO','ENVIANDO'].includes(event.status))return query(repo,event,doc,cert,actor);
  if(event.status==='PREPARADO'){event=await repo.fiscalActionUpdate(event,{status:'ASSINADO',signed_xml:signFiscalXML(SignedXml,buildFiscalAction(doc,event),cert,'infEvento')},actor);}
  if(event.status==='REJEITADO')event=await repo.fiscalActionUpdate(event,{status:'ASSINADO'},actor);
  event=await repo.fiscalActionUpdate(event,{status:'ENVIANDO',lease_until:new Date(Date.now()+70000).toISOString()},actor);
  let patch;try{const r=await wire.soap(cert,doc.environment,'NFeRecepcaoEvento4','nfeRecepcaoEventoNF','<envEvento xmlns="'+NFE_NS+'" versao="1.00">'+tag('idLote',event.sequence)+stripDeclaration(event.signed_xml)+'</envEvento>');patch=normalize(doc,event,findXML(r.parsed,'retEvento'));}
  catch(error){patch={status:'INCERTO',last_error:{code:error.code||'FISCAL_EVENT_CONNECTION',message:error instanceof AppError?error.message:'A resposta do evento não foi confirmada. Consulte o processamento.'}};}
  event=await repo.fiscalActionUpdate(event,{...patch,lease_until:null},actor);if(event.last_error?.code==='573')return query(repo,event,doc,cert,actor);return event;
 };
 const read=async(repo,path,params,ctx)=>{
  const list=path.match(/^\/api\/fiscal\/documentos\/([0-9a-f-]{36})\/eventos$/i);if(list){const doc=await repo.fiscalGet(list[1]);return {documento:{id:doc.id,kind:doc.kind,environment:doc.environment,number:doc.number,series:doc.series,status:doc.status},canManage:allowed(ctx,'RHCS','eventos'),conditions:CCE_CONDITIONS,eventos:(await repo.fiscalActions(doc.id)).map(actionSummary)};}
  const file=path.match(/^\/api\/fiscal\/eventos\/([0-9a-f-]{36})\/(xml|pdf)$/i);if(file){const event=await repo.fiscalActionGet(file[1]),doc=await repo.fiscalGet(event.document_id),name=event.kind+'_'+doc.number+'_'+event.sequence+(doc.environment===2?'_HML':'');if(file[2]==='pdf')return new Response(await pdfGenerator(doc,event),{headers:{'Content-Type':'application/pdf','Content-Disposition':'attachment; filename="'+name+'.pdf"'}});const xml=event.response_xml||event.signed_xml;if(!xml)throw new AppError(409,'FISCAL_EVENT_NOT_READY','Evento ainda não assinado.');return new Response(xml,{headers:{'Content-Type':'application/xml','Content-Disposition':'attachment; filename="'+name+'.xml"'}});}
 };
 const write=async(repo,path,req,bytes,context)=>{
  const issue=path.match(/^\/api\/fiscal\/documentos\/([0-9a-f-]{36})\/eventos$/i),action=path.match(/^\/api\/fiscal\/eventos\/([0-9a-f-]{36})\/(consultar|reenviar)$/i);if(!issue&&!action)return undefined;
  requireAccess(context.ctx,'RHCS','eventos');let body;try{body=JSON.parse(new TextDecoder().decode(bytes));}catch{throw new AppError(400,'JSON','Dados do evento inválidos.');}
  if(issue){const doc=await repo.fiscalGet(issue[1]);if(doc.environment===1&&body.confirmar!==true)throw new AppError(400,'CONFIRM','Confirme o registro do evento fiscal real.');const text=String(body.text||'').trim().replace(/[\x00-\x1f]/g,' ');
   buildFiscalAction(doc,{kind:body.kind,text,sequence:1,created_at:context.now});const hash=Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(body.kind+'\n'+text))),b=>b.toString(16).padStart(2,'0')).join('');
   const event=await repo.fiscalActionReserve({p_document_id:doc.id,p_kind:body.kind,p_request_id:context.requestId,p_payload_hash:hash,p_text:text,p_actor:context.actor});return actionSummary(await send(repo,event,doc,await credentials(repo,doc),context.actor));}
  let event=await repo.fiscalActionGet(action[1]);const doc=await repo.fiscalGet(event.document_id),cert=await credentials(repo,doc);
  if(action[2]==='consultar')return actionSummary(await query(repo,event,doc,cert,context.actor));
  if(!body.confirmar||event.status!=='INCERTO'||event.last_error?.code!=='EVENTO_NAO_LOCALIZADO'||Date.now()-Date.parse(event.created_at)<30000)throw new AppError(409,'FISCAL_EVENT_RETRY','Consulte o evento e confirme que ele ainda não foi localizado antes de reenviar os mesmos bytes.');
  event=await repo.fiscalActionUpdate(event,{status:'ASSINADO'},context.actor);return actionSummary(await send(repo,event,doc,cert,context.actor));
 };
 return {read,write,query,send};
}
