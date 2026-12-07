import test from 'node:test';import assert from 'node:assert/strict';
import {createGateway,authentication} from '../olv-fiscal/nfse-node/transport.mjs';
import {createNFSeTransport} from '../olv-fiscal/fiscal-nfse-transport.mjs';
import {cert} from './olv-fiscal-xml.test.mjs';
const secret='synthetic-test-only-'.repeat(4),cnpj='11222333000181';
test('transporte HMAC envia A1 somente ao servidor configurado e preserva resposta oficial',async()=>{
 let count=0;const gateway=createGateway({secret,cnpj,forward:async data=>{count++;assert.equal(data.environment,2);assert.equal(data.path,'/nfse');assert.equal(data.certificate.privateKeyPem,cert.privateKeyPem);return {status:201,raw:'{"teste":true}'};}});
 const transport=createNFSeTransport({getConfig:async()=>({url:'https://private-node.example.test/nfse-transport',secret}),fetcher:async(url,options)=>{assert.equal(url.hostname,'private-node.example.test');return gateway(new Request(url,options));}});
 assert.deepEqual(await transport(cert,'https://sefin.producaorestrita.nfse.gov.br/SefinNacional/nfse',{method:'POST',body:'{"dpsXmlGZipB64":"synthetic"}'}),{status:201,ok:true,raw:'{"teste":true}'});assert.equal(count,1);
});
test('gateway rejeita chamada sem assinatura, adulteração, replay e caminho fora de escopo',async()=>{
 let count=0;const gateway=createGateway({secret,cnpj,forward:async()=>{count++;return {status:200,raw:'{}'};}}),time=String(Date.now()),nonce=crypto.randomUUID(),body=JSON.stringify({certificate:cert,environment:2,path:'/nfse',method:'POST',body:'{}'});
 const request=(raw=body,id=nonce)=>new Request('https://node.test/nfse-transport',{method:'POST',headers:{'X-OLV-Time':time,'X-OLV-Nonce':id,'X-OLV-Signature':authentication(secret,time,id,body)},body:raw});
 assert.equal((await gateway(new Request('https://node.test/nfse-transport',{method:'POST',body}))).status,401);
 assert.equal((await gateway(request(body+' '))).status,401);assert.equal((await gateway(request())).status,200);assert.equal((await gateway(request())).status,409);
 const bad=JSON.stringify({certificate:cert,environment:2,path:'/admin',method:'GET',body:''}),id=crypto.randomUUID();assert.equal((await gateway(new Request('https://node.test/nfse-transport',{method:'POST',headers:{'X-OLV-Time':time,'X-OLV-Nonce':id,'X-OLV-Signature':authentication(secret,time,id,bad)},body:bad}))).status,400);assert.equal(count,1);
});
test('conector não publica A1 quando não há configuração e recusa destino sem HTTPS',async()=>{
 let calls=0;const fetcher=async()=>{calls++;throw Error('Should not send');};
 await assert.rejects(createNFSeTransport({getConfig:async()=>null,fetcher})(cert,'https://sefin.nfse.gov.br/SefinNacional/nfse'),error=>error.code==='NFSE_TRANSPORT_REQUIRED');
 await assert.rejects(createNFSeTransport({getConfig:async()=>({url:'http://node.test',secret}),fetcher})(cert,'https://sefin.nfse.gov.br/SefinNacional/nfse'),error=>error.code==='NFSE_TRANSPORT_CONFIG');assert.equal(calls,0);
});
