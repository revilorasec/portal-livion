import {AppError} from './domain.mjs';
export function createNFSeTransport({getConfig,fetcher=fetch,now=Date.now}){
 return async(certificate,url,options={})=>{
  const config=await getConfig();if(!config?.url||!config?.secret)throw new AppError(423,'NFSE_TRANSPORT_REQUIRED','O conector Node da NFS-e Nacional ainda precisa ser publicado e conectado ao portal.');
  const upstream=new URL(url),target=new URL(config.url);if(target.protocol!=='https:'||target.username||target.password||target.search||target.hash)throw new AppError(503,'NFSE_TRANSPORT_CONFIG','Configuração do conector nacional inválida.');
  const environment=['sefin.nfse.gov.br','adn.nfse.gov.br'].includes(upstream.hostname)?1:['sefin.producaorestrita.nfse.gov.br','adn.producaorestrita.nfse.gov.br'].includes(upstream.hostname)?2:null,service=upstream.hostname.startsWith('adn.')?'parametrizacao':'sefin';
  const prefix=service==='parametrizacao'?'/parametrizacao':'/SefinNacional';if(!environment||!upstream.pathname.startsWith(prefix+'/')||upstream.search)throw new AppError(400,'NFSE_SCOPE','Serviço nacional fora do escopo.');
  const body=JSON.stringify({environment,service,path:upstream.pathname.slice(prefix.length),method:options.method||'GET',body:options.body||'',certificate:{certPem:certificate.certPem,chainPem:certificate.chainPem,privateKeyPem:certificate.privateKeyPem}}),time=String(now()),nonce=crypto.randomUUID();
  const hash=Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(body))),b=>b.toString(16).padStart(2,'0')).join('');
  const key=await crypto.subtle.importKey('raw',new TextEncoder().encode(config.secret),{name:'HMAC',hash:'SHA-256'},false,['sign']);
  const signature=Array.from(new Uint8Array(await crypto.subtle.sign('HMAC',key,new TextEncoder().encode(time+'\n'+nonce+'\n'+hash))),b=>b.toString(16).padStart(2,'0')).join('');
  let response;try{response=await fetcher(target,{method:'POST',headers:{'Content-Type':'application/json','X-OLV-Time':time,'X-OLV-Nonce':nonce,'X-OLV-Signature':signature},body,redirect:'error',signal:AbortSignal.timeout(40000)});}catch{throw new AppError(503,'NFSE_TRANSPORT','O conector nacional não respondeu. Consulte a DPS antes de reenviar.');}
  const data=await response.json().catch(()=>null);if(!response.ok||!Number.isInteger(data?.status)||typeof data?.raw!=='string'||data.raw.length>6*1024*1024)throw new AppError(503,'NFSE_TRANSPORT','O conector nacional não confirmou a comunicação. Consulte a DPS antes de reenviar.');
  return {status:data.status,ok:data.status>=200&&data.status<300,raw:data.raw};
 };
}
