import {AppError} from './domain.mjs';import {NFE_NS,xmlEscape}from'./fiscal-xml.mjs';
export const NFSE_BASE=Object.freeze({1:'https://sefin.nfse.gov.br/SefinNacional',2:'https://sefin.producaorestrita.nfse.gov.br/SefinNacional'});
const NFE_HOST=Object.freeze({1:'https://nfe.fazenda.mg.gov.br/nfe2/services/',2:'https://hnfe.fazenda.mg.gov.br/nfe2/services/'});
const fail=(code,message)=>{throw new AppError(503,code,message);};
export const stripDeclaration=xml=>xml.replace(/^\s*<\?xml[^?]*\?>\s*/,'');
export function findXML(node,name){if(!node||typeof node!=='object')return null;if(node[name])return node[name];for(const value of Object.values(node)){const found=findXML(value,name);if(found)return found;}return null;}
export async function gzipBase64(xml){const stream=new Blob([xml]).stream().pipeThrough(new CompressionStream('gzip'));const bytes=new Uint8Array(await new Response(stream).arrayBuffer());let s='';for(let i=0;i<bytes.length;i+=32768)s+=String.fromCharCode(...bytes.subarray(i,i+32768));return btoa(s);}
export async function ungzipBase64(value){if(typeof value!=='string'||value.length>4*1024*1024||!/^[A-Za-z0-9+/=\s]+$/.test(value))fail('FISCAL_RESPONSE','Documento fiscal retornado em formato inválido.');
 const bytes=Uint8Array.from(atob(value.replace(/\s/g,'')),c=>c.charCodeAt(0)),reader=new Blob([bytes]).stream().pipeThrough(new DecompressionStream('gzip')).getReader();let size=0;const chunks=[];
 try{for(;;){const {value,done}=await reader.read();if(done)break;size+=value.length;if(size>8*1024*1024){await reader.cancel();fail('FISCAL_RESPONSE','Documento fiscal retornado acima do limite.');}chunks.push(value);}}finally{reader.releaseLock();}
 const result=new Uint8Array(size);let offset=0;for(const part of chunks){result.set(part,offset);offset+=part.length;}return new TextDecoder().decode(result);
}
export function createFiscalWire({createClient,fetcher=fetch,parseXML,buildXML,nfseTransport}){
 const request=async(cert,url,options={})=>{if(new URL(url).hostname.endsWith('.nfse.gov.br')){if(!nfseTransport)throw new AppError(423,'NFSE_TRANSPORT_REQUIRED','Configure o conector nacional de NFS-e.');return nfseTransport(cert,url,options);}const client=createClient({cert:cert.chainPem||cert.certPem,key:cert.privateKeyPem,http2:false});try{
   const response=await fetcher(url,{...options,client,redirect:'error',signal:AbortSignal.timeout(30000)});const raw=await response.text();if(raw.length>6*1024*1024)fail('FISCAL_RESPONSE','Resposta fiscal acima do limite.');return {status:response.status,ok:response.ok,raw};
  }catch(error){if(error instanceof AppError)throw error;const detail=[error?.message,error?.cause?.message,error?.cause?.code].filter(Boolean).join(' '),cause=/certificate|unknownissuer|TLS|SSL|handshake/i.test(detail)?'TLS':/dns|resolve|name or service/i.test(detail)?'DNS':/redirect/i.test(detail)?'REDIRECT':/abort|timeout|timed out/i.test(detail)?'TIMEOUT':'NETWORK';console.warn('Fiscal connection failed',new URL(url).hostname,cause);fail('FISCAL_'+cause,'A conexão com o serviço fiscal não foi concluída ('+cause+'). Consulte o processamento antes de tentar reenviar.');}finally{client.close();}};
 const parse=xml=>{if(/<!DOCTYPE|<!ENTITY/i.test(xml))fail('FISCAL_RESPONSE','Resposta XML fiscal inválida.');try{return parseXML(xml);}catch{fail('FISCAL_RESPONSE','Não foi possível interpretar a resposta fiscal.');}};
 const soap=async(cert,env,service,operation,body)=>{
  const ns='http://www.portalfiscal.inf.br/nfe/wsdl/'+service;
  const response=await request(cert,NFE_HOST[env]+service,{method:'POST',headers:{'Content-Type':'application/soap+xml; charset=utf-8; action="'+ns+'/'+operation+'"'},body:'<?xml version="1.0" encoding="UTF-8"?><soap12:Envelope xmlns:soap12="http://www.w3.org/2003/05/soap-envelope"><soap12:Body><nfeDadosMsg xmlns="'+ns+'">'+body+'</nfeDadosMsg></soap12:Body></soap12:Envelope>'});
  if(!response.ok)fail('SEFAZ_HTTP','A SEFAZ respondeu HTTP '+response.status+'. Consulte a situação antes de reenviar.');return {...response,parsed:parse(response.raw)};
 };
 const normalizeNFe=(doc,response,ret)=>{
  if(!ret?.cStat)fail('SEFAZ_RESPONSE','A SEFAZ não devolveu uma situação reconhecida.');
  if(ret.tpAmb&&String(ret.tpAmb)!==String(doc.environment))fail('SEFAZ_ENVIRONMENT','O ambiente da resposta diverge do documento.');
  const prot=ret.protNFe||findXML(ret,'protNFe'),info=Array.isArray(prot)?prot[0]?.infProt:prot?.infProt;
  const code=String(info?.cStat||ret.cStat),message=String(info?.xMotivo||ret.xMotivo||'');
  if(['100','150'].includes(code)){
   if(info.chNFe!==doc.access_key||String(info.tpAmb)!==String(doc.environment)||!/^\d{10,20}$/.test(info.nProt||''))fail('SEFAZ_DOCUMENT','A autorização não corresponde à nota enviada.');
   const signed=parse(doc.signed_xml),digest=signed.NFe?.Signature?.SignedInfo?.Reference?.DigestValue;if(info.digVal&&digest&&info.digVal!==digest)fail('SEFAZ_DIGEST','A autorização retornada contém um resumo diferente da nota assinada.');
   const protXML=buildXML({protNFe:{'@_xmlns':NFE_NS,'@_versao':'4.00',infProt:info}});
   const cancelled=['101','151','155'].includes(String(ret.cStat));if(cancelled&&(ret.chNFe!==doc.access_key||String(ret.tpAmb)!==String(doc.environment)))fail('SEFAZ_DOCUMENT','A consulta de cancelamento não corresponde à nota enviada.');
   return {status:cancelled?'CANCELADO':'AUTORIZADO',protocol:info.nProt,response_xml:'<?xml version="1.0" encoding="UTF-8"?><nfeProc xmlns="'+NFE_NS+'" versao="4.00">'+stripDeclaration(doc.signed_xml)+protXML+'</nfeProc>',last_error:null,code:cancelled?String(ret.cStat):code,message};
  }
  if(['103','105'].includes(code))return {status:'PROCESSANDO',receipt:ret.infRec?.nRec||doc.receipt,last_error:{code,message},code,message};
  if(['106','108','109','204','217','539','656'].includes(code))return {status:'INCERTO',last_error:{code,message},code,message};
  return {status:'REJEITADO',last_error:{code,message},code,message};
 };
 const queryNFe=async(cert,doc)=>{if(doc.receipt){const r=await soap(cert,doc.environment,'NFeRetAutorizacao4','nfeRetAutorizacaoLote','<consReciNFe xmlns="'+NFE_NS+'" versao="4.00"><tpAmb>'+doc.environment+'</tpAmb><nRec>'+xmlEscape(doc.receipt)+'</nRec></consReciNFe>');return normalizeNFe(doc,r,findXML(r.parsed,'retConsReciNFe'));}
   const {officialRaw,...result}=await inspectNFe(cert,doc);return result;
 };
 const inspectNFe=async(cert,doc)=>{
   const r=await soap(cert,doc.environment,'NFeConsultaProtocolo4','nfeConsultaNF','<consSitNFe xmlns="'+NFE_NS+'" versao="4.00"><tpAmb>'+doc.environment+'</tpAmb><xServ>CONSULTAR</xServ><chNFe>'+doc.access_key+'</chNFe></consSitNFe>');return {...normalizeNFe(doc,r,findXML(r.parsed,'retConsSitNFe')),officialRaw:r.raw};
 };
 const sendNFe=async(cert,doc)=>{const r=await soap(cert,doc.environment,'NFeAutorizacao4','nfeAutorizacaoLote','<enviNFe xmlns="'+NFE_NS+'" versao="4.00"><idLote>'+doc.number+'</idLote><indSinc>1</indSinc>'+stripDeclaration(doc.signed_xml)+'</enviNFe>');const normalized=normalizeNFe(doc,r,findXML(r.parsed,'retEnviNFe'));if(['204','539'].includes(normalized.code))return queryNFe(cert,doc);return normalized;};
 const json=raw=>{try{return JSON.parse(raw);}catch{fail('NFSE_RESPONSE','O serviço nacional não devolveu uma resposta JSON reconhecida.');}};
 const errorDescription=raw=>{try{const data=json(raw),error=(data.erros||data.mensagens||(data.erro?[data.erro]:[]))[0];return String(error?.Codigo||error?.codigo||'')+' — '+String(error?.Descricao||error?.descricao||data.mensagem||'')+(error?.Complemento?' '+error.Complemento:'');}catch{return 'Resposta não reconhecida.';}};
 const normalizeNFSe=async(doc,response)=>{
  const data=json(response.raw),encoded=data.nfseXmlGZipB64||data.xmlGZipB64;
  if(response.ok&&encoded){const xml=await ungzipBase64(encoded),parsed=parse(xml),info=parsed.NFSe?.infNFSe,infDPS=info?.DPS?.infDPS;
   if(!info?.nNFSe||infDPS?.['@_Id']!==doc.access_key||String(infDPS.tpAmb)!==String(doc.environment))fail('NFSE_DOCUMENT','A NFS-e retornada não corresponde à DPS enviada.');
   const digest=info.DPS?.Signature?.SignedInfo?.Reference?.DigestValue,expected=parse(doc.signed_xml)?.DPS?.Signature?.SignedInfo?.Reference?.DigestValue;
   if(digest&&expected&&digest!==expected)fail('NFSE_DIGEST','A DPS retornada já pertence a outra operação com a mesma série e numeração. Não é seguro reaproveitar essa autorização.');
   if(String(infDPS.valores?.vServPrest?.vServ)!==String(parse(doc.signed_xml).DPS.infDPS.valores.vServPrest.vServ))fail('NFSE_TOTAL','O valor autorizado diverge da DPS enviada.');
   const key=String(info['@_Id']||'').replace(/^NFS/,'');if(!/^[A-Z0-9]{50}$/.test(key)||data.chaveAcesso&&data.chaveAcesso!==key)fail('NFSE_KEY','A chave da NFS-e retornada é inválida.');
   return {status:'AUTORIZADO',protocol:String(info.nNFSe),response_xml:xml,last_error:null,code:'AUTORIZADO',message:'NFS-e autorizada',authorized_key:key};
  }
  const errors=data.erros||data.mensagens||(data.erro?[data.erro]:[{Codigo:String(response.status),Descricao:data.mensagem||'O serviço nacional não autorizou a DPS.'}]);
  return {status:response.status===400||response.status===422?'REJEITADO':'INCERTO',last_error:{code:String(errors[0]?.Codigo||errors[0]?.codigo||response.status),message:String(errors[0]?.Descricao||errors[0]?.descricao||data.mensagem||'Falha na emissão nacional'),details:errors.slice(0,20),service:{environment:data.tipoAmbiente,version:data.versaoAplicativo,processedAt:data.dataHoraProcessamento}},code:String(response.status),message:'DPS não autorizada'};
 };
 const queryNFSe=async(cert,doc)=>{const identifier=String(doc.access_key).replace(/^DPS/,'');if(!/^\d{42}$/.test(identifier))throw new AppError(400,'NFSE_DPS_ID','Identificação da DPS inválida.');const result=await request(cert,NFSE_BASE[doc.environment]+'/dps/'+identifier);if(result.status===404)return {status:'INCERTO',last_error:{code:'DPS_NAO_LOCALIZADA',message:'A DPS ainda não foi localizada. Aguarde a confirmação antes de reenviar.'},code:'404'};
  if(!result.ok)fail('NFSE_QUERY','Não foi possível consultar a DPS. HTTP '+result.status+' · '+errorDescription(result.raw));const lookup=json(result.raw),key=lookup.chaveAcesso;if(!/^[A-Z0-9]{50}$/.test(key||''))fail('NFSE_KEY','A consulta da DPS não retornou uma chave válida.');return normalizeNFSe(doc,await request(cert,NFSE_BASE[doc.environment]+'/nfse/'+key));};
 const sendNFSe=async(cert,doc)=>{const response=await request(cert,NFSE_BASE[doc.environment]+'/nfse',{method:'POST',headers:{'Content-Type':'application/json','Accept':'application/json'},body:JSON.stringify({dpsXmlGZipB64:await gzipBase64(doc.signed_xml)})});if(response.status===409)return queryNFSe(cert,doc);return normalizeNFSe(doc,response);};
 const nfseParameters=async(cert,environment,municipality,service)=>{
  if(!/^[12]$/.test(String(environment))||!/^\d{7}$/.test(municipality)||service&&!/^\d{6}$/.test(service))throw new AppError(400,'NFSE_PARAMETERS','Parâmetros municipais inválidos.');
  const base=environment===1?'https://adn.nfse.gov.br/parametrizacao':'https://adn.producaorestrita.nfse.gov.br/parametrizacao',date=new Date(Date.now()-3*3600000).toISOString().slice(0,10);
  const response=await request(cert,base+'/'+municipality+'/'+(service?service.slice(0,2)+'.'+service.slice(2,4)+'.'+service.slice(4,6)+'.000/'+date+'/aliquota':'convenio'));
  if(!response.ok)fail('NFSE_PARAMETERS','A consulta de parâmetros municipais respondeu HTTP '+response.status+' · '+errorDescription(response.raw));return json(response.raw);
 };
 return {sendNFe,queryNFe,inspectNFe,sendNFSe,queryNFSe,nfseParameters,soap};
}
