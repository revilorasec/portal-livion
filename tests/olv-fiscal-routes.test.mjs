import test from 'node:test';import assert from 'node:assert/strict';
import {createGateway,authentication} from '../olv-fiscal/nfse-node/transport.mjs';
import {createNFSeTransport} from '../olv-fiscal/fiscal-nfse-transport.mjs';
import {cert} from './olv-fiscal-xml.test.mjs';
const secret='synthetic-test-only-'.repeat(4),cnpj='11222333000181';
test('consulta da DPS usa 42 dígitos e parametrização usa somente ADN oficial',async()=>{
 const calls=[],gateway=createGateway({secret,cnpj,forward:async data=>{calls.push(data);return {status:200,raw:'{}'};}});
 const transport=createNFSeTransport({getConfig:async()=>({url:'https://test.example/nfse-transport',secret}),fetcher:(url,options)=>gateway(new Request(url,options))});
 await transport(cert,'https://sefin.producaorestrita.nfse.gov.br/SefinNacional/dps/'+'1'.repeat(42));
 await transport(cert,'https://adn.producaorestrita.nfse.gov.br/parametrizacao/3159605/convenio');
 assert.equal(calls[0].service,'sefin');assert.equal(calls[0].path,'/dps/'+'1'.repeat(42));assert.equal(calls[1].service,'parametrizacao');
 await assert.rejects(transport(cert,'https://adn.attacker.test/parametrizacao/3159605/convenio'),e=>e.code==='NFSE_SCOPE');
 const raw=JSON.stringify({certificate:cert,environment:2,service:'parametrizacao',path:'/3159605/convenio',method:'POST',body:'{}'}),time=String(Date.now()),nonce=crypto.randomUUID();
 assert.equal((await gateway(new Request('https://test.example/nfse-transport',{method:'POST',headers:{'x-olv-time':time,'x-olv-nonce':nonce,'x-olv-signature':authentication(secret,time,nonce,raw)},body:raw}))).status,400);assert.equal(calls.length,2);
});
