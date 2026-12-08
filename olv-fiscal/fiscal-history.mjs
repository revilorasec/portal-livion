import {AppError,requireAccess} from './domain.mjs';import {digits} from './rhcs-model.mjs';import {documentInfo} from './rhcs-read.mjs';import {certificateValue} from './rhcs-certificate.mjs';import {NFE_NS} from './fiscal-xml.mjs';
const fail=message=>{throw new AppError(409,'HISTORY_DOCUMENT',message);};
const sha=async value=>Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(value))),b=>b.toString(16).padStart(2,'0')).join('');
const collect=(node,name)=>{if(!node||typeof node!=='object')return [];return Object.entries(node).flatMap(([key,value])=>key===name?(Array.isArray(value)?value:[value]):Array.isArray(value)?value.flatMap(v=>collect(v,name)):collect(value,name));};
export function xmlFragments(xml,name){const pattern=new RegExp('<(?:([A-Za-z_][\\w.-]*):)?'+name+'\\b[\\s\\S]*?<\\/(?:\\1:)?'+name+'>','g');return [...xml.matchAll(pattern)].map(m=>{let value=m[0];if(!m[1]&&!/^<[^>]+\bxmlns=/.test(value))value=value.replace('>', ' xmlns="'+NFE_NS+'">');return value;});}
export function readHistoricalNFe(xml,key,issuer,parseXML){
 if(xml.length>2*1024*1024||/<!DOCTYPE|<!ENTITY/i.test(xml))fail('XML histórico inválido.');const parsed=parseXML(xml),nfe=parsed.nfeProc?.NFe||parsed.NFe,info=nfe?.infNFe,prot=parsed.nfeProc?.protNFe?.infProt;
 if(info?.['@_Id']!=='NFe'+key||digits(info?.emit?.CNPJ)!==digits(issuer.cnpj)||String(info?.ide?.tpAmb)!=='1'||String(info?.ide?.mod)!=='55'||!nfe.Signature)fail('O XML não corresponde a uma NF-e de produção da RH Comércio.');
 if(prot&&(prot.chNFe!==key||!['100','150'].includes(String(prot.cStat))))fail('Protocolo histórico incompatível com a NF-e.');const fragments=xmlFragments(xml,'NFe');if(fragments.length!==1)fail('O XML não contém uma única NF-e assinada.');
 return {kind:'NFE',environment:1,access_key:key,number:Number(info.ide.nNF),series:Number(info.ide.serie),issued_at:info.ide.dhEmi,protocol:prot?.nProt||'',signed_xml:fragments[0],payload:{origin:'WINDOWS',issuer,payload:{type:'HISTORICO_WINDOWS',dest:{nome:info.dest?.xNome||''},itens:[]}}};
}
export function createFiscalHistory({wire,parseXML}){
 return async(repo,path,req,bytes,context)=>{
  const match=path.match(/^\/api\/fiscal\/historico\/(\d+)\/vincular$/);if(!match)return undefined;requireAccess(context.ctx,'RHCS','eventos');
  const note=(await repo.data('GNFE')).find(n=>Number(n.id_nfe)===Number(match[1]));if(!note||!/^\d{44}$/.test(note.chave||''))fail('Nota histórica sem chave válida.');
  const existing=await repo.fiscalByKey(note.chave);if(existing)return {ok:true,id:existing.id};
  const issuer=(await repo.data('DADOSEMPRESA'))[0],file=await documentInfo(repo,'xml',note.chave);if(!file)fail('Importe o XML autorizado desta nota no histórico antes de registrar eventos.');
  const response=await repo.file(file.objectKey),xml=await response.text(),doc=readHistoricalNFe(xml,note.chave,issuer,parseXML),cert=await certificateValue(repo);
  if(cert.metadata.cnpj!==digits(issuer.cnpj))fail('Certificado de outra empresa.');const result=await wire.inspectNFe(cert,doc);
  if(!['AUTORIZADO','CANCELADO'].includes(result.status))throw new AppError(409,'HISTORY_SEFAZ','A SEFAZ não confirmou uma autorização válida para esta nota: '+(result.message||result.status));
  const sourceId='WINDOWS:'+note.id_nfe,events=[],sequence={};
  for(const fragment of xmlFragments(result.officialRaw,'procEventoNFe')){const p=parseXML(fragment).procEventoNFe,info=p?.retEvento?.infEvento,event=p?.evento?.infEvento,kind=info?.tpEvento==='110110'?'CCE':info?.tpEvento==='110111'?'CANCELAMENTO':null;
   if(!kind||info.chNFe!==note.chave||String(info.tpAmb)!=='1'||!['135','155'].includes(String(info.cStat))||!/^\d{10,20}$/.test(info.nProt||''))continue;
   const n=Number(info.nSeqEvento),text=String(kind==='CCE'?event?.detEvento?.xCorrecao:event?.detEvento?.xJust);if(!Number.isInteger(n)||n<1||n>20||!text||event.chNFe!==note.chave||digits(event.CNPJ)!==digits(issuer.cnpj))fail('Evento histórico incompatível com a RH Comércio.');sequence[kind]=Math.max(sequence[kind]||0,n);events.push({kind,sequence:n,text,protocol:info.nProt,created_at:event.dhEvento,signed_xml:xmlFragments(fragment,'evento')[0],response_xml:'<?xml version="1.0" encoding="UTF-8"?>'+fragment,payload_hash:await sha(kind+'\n'+text)});
  }
  const payload={...doc.payload,historicalEventSequence:sequence},stored=await repo.fiscalImportHistory({p_source_id:sourceId,p_access_key:doc.access_key,p_number:doc.number,p_series:doc.series,p_issued_at:doc.issued_at,p_status:result.status,p_protocol:result.protocol,p_signed_xml:doc.signed_xml,p_response_xml:result.response_xml,p_payload:payload,p_payload_hash:await sha(JSON.stringify(payload)+doc.signed_xml),p_events:events,p_actor:context.actor});
  return {ok:true,id:stored.id,status:stored.status,imported:true};
 };
}
