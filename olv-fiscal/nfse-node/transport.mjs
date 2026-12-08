import https from 'node:https';
import {createHash,createHmac,timingSafeEqual,X509Certificate,createPrivateKey} from 'node:crypto';
const bases={1:'https://sefin.nfse.gov.br/SefinNacional',2:'https://sefin.producaorestrita.nfse.gov.br/SefinNacional'};
const parameterBases={1:'https://adn.nfse.gov.br/parametrizacao',2:'https://adn.producaorestrita.nfse.gov.br/parametrizacao'};
const headers={'Content-Type':'application/json','Cache-Control':'no-store','X-Content-Type-Options':'nosniff'};
const digest=body=>createHash('sha256').update(body).digest('hex');
export const authentication=(secret,time,nonce,body)=>createHmac('sha256',secret).update(time+'\n'+nonce+'\n'+digest(body)).digest('hex');
export function forwardOfficial({certificate,environment,path,method,body,service='sefin'}){
 return new Promise((resolve,reject)=>{
  const request=https.request(new URL((service==='parametrizacao'?parameterBases:bases)[environment]+path),{method,cert:certificate.chainPem||certificate.certPem,key:certificate.privateKeyPem,
   minVersion:'TLSv1.2',rejectUnauthorized:true,agent:false,headers:{Accept:'application/json',...(method==='POST'?{'Content-Type':'application/json','Content-Length':Buffer.byteLength(body)}:{})}},response=>{
    let size=0;const parts=[];response.on('data',part=>{size+=part.length;if(size>6*1024*1024){request.destroy();reject(Error('RESPONSE_LIMIT'));}else parts.push(part);});
    response.on('end',()=>resolve({status:response.statusCode,raw:Buffer.concat(parts).toString('utf8')}));response.on('error',reject);
   });
  request.setTimeout(30000,()=>request.destroy(Error('UPSTREAM_TIMEOUT')));request.on('error',reject);request.end(method==='POST'?body:undefined);
 });
}
export function createGateway({secret,cnpj,now=Date.now,forward=forwardOfficial}){
 const used=new Map();const reply=(status,data)=>Response.json(data,{status,headers});
 return async request=>{
  if(request.method==='GET')return reply(200,{ok:true,service:'OLV Fiscal RHCS · NFS-e TLS'});
  if(request.method!=='POST')return reply(405,{error:'METHOD'});
  if(!secret||secret.length<32||!/^\d{14}$/.test(cnpj||''))return reply(503,{error:'NOT_CONFIGURED'});
  if(Number(request.headers.get('content-length'))>1024*1024)return reply(413,{error:'BODY_LIMIT'});
  const raw=await request.text();if(Buffer.byteLength(raw)>1024*1024)return reply(413,{error:'BODY_LIMIT'});
  const time=request.headers.get('x-olv-time')||'',nonce=request.headers.get('x-olv-nonce')||'',signature=request.headers.get('x-olv-signature')||'';
  if(!/^\d{13}$/.test(time)||Math.abs(now()-Number(time))>60000||!/^[-a-f0-9]{36}$/.test(nonce)||!/^[a-f0-9]{64}$/.test(signature))return reply(401,{error:'AUTH'});
  if(!timingSafeEqual(Buffer.from(signature,'hex'),Buffer.from(authentication(secret,time,nonce,raw),'hex')))return reply(401,{error:'AUTH'});
  for(const [id,expires]of used)if(expires<now())used.delete(id);if(used.has(nonce))return reply(409,{error:'REPLAY'});if(used.size>2000)return reply(429,{error:'RATE_LIMIT'});used.set(nonce,now()+120000);
  let data;try{data=JSON.parse(raw);}catch{return reply(400,{error:'JSON'});}
  if(![1,2].includes(data.environment)||typeof data.path!=='string'||typeof data.body!=='string')return reply(400,{error:'REQUEST'});
  const service=data.service||'sefin';
  const valid=service==='sefin'&&(data.method==='POST'&&data.path==='/nfse'||data.method==='GET'&&/^(?:\/dps\/\d{42}|\/nfse\/[A-Z0-9]{50})$/.test(data.path))||service==='parametrizacao'&&data.method==='GET'&&/^(?:\/\d{7}\/convenio|\/\d{7}\/\d{2}\.\d{2}\.\d{2}\.\d{3}\/\d{4}-\d{2}-\d{2}\/aliquota)$/.test(data.path);
  if(!valid||data.method==='GET'&&data.body)return reply(400,{error:'SCOPE'});
  try{const certificate=new X509Certificate(data.certificate.certPem),privateKey=createPrivateKey(data.certificate.privateKeyPem);
   if(!certificate.subject.includes(cnpj)||!certificate.checkPrivateKey(privateKey)||Date.parse(certificate.validTo)<=now()||Date.parse(certificate.validFrom)>now())return reply(403,{error:'CERTIFICATE'});
  }catch{return reply(403,{error:'CERTIFICATE'});}
  try{const response=await forward(data);if(!Number.isInteger(response.status)||typeof response.raw!=='string')throw Error('UPSTREAM');return reply(200,response);}
  catch{return reply(502,{error:'NFSE_CONNECTION',message:'O serviço nacional não confirmou a comunicação. Consulte a DPS antes de reenviar.'});}
 };
}
