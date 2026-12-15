import test from 'node:test';import assert from 'node:assert/strict';import {createRequire}from'node:module';import {writeFileSync,mkdirSync}from'node:fs';
import {buildNFe,buildDPS,signFiscalXML,accessKey,itemCents}from'../olv-fiscal/fiscal-xml.mjs';
const require=createRequire(import.meta.url),deps=(process.env.OLV_TEST_DEPS||'C:/Users/cesar/AppData/Local/Temp/olv-web-deps-AQdMWP')+'/node_modules';
const forge=require(deps+'/node-forge'),{SignedXml}=require(deps+'/xml-crypto'),{DOMParser}=require(deps+'/@xmldom/xmldom');
const keys=forge.pki.rsa.generateKeyPair(2048),certificate=forge.pki.createCertificate();certificate.publicKey=keys.publicKey;certificate.serialNumber='01';certificate.validity.notBefore=new Date(Date.now()-1000);certificate.validity.notAfter=new Date(Date.now()+86400000);const attrs=[{name:'commonName',value:'TESTE SEM VALOR FISCAL:11222333000181'}];certificate.setSubject(attrs);certificate.setIssuer(attrs);certificate.sign(keys.privateKey,forge.md.sha256.create());
export const cert={privateKeyPem:forge.pki.privateKeyToPem(keys.privateKey),certPem:forge.pki.certificateToPem(certificate)};
export const issuer={cnpj:'11222333000181',razao:'EMPRESA FICTICIA PARA TESTES',nome:'TESTE',crt:'1',ie:'0012345678901',enderemi:'RUA FICTICIA',bairroemi:'CENTRO',codmun:'3159605',cidade:'SANTA RITA DO SAPUCAI',estado:'MG',cep:'37540000'};
export const payload={type:'DEVOLUCAO',referencias:['3'.repeat(44)],natureza:'Retorno de conserto',cfop:'5916',dest:{nome:'CLIENTE FICTICIO',cnpj:'04252011000110',ie:'123456789',endereco:'RUA TESTE',numero:'1',bairro:'CENTRO',codmun:'3159605',cidade:'SANTA RITA DO SAPUCAI',uf:'MG',cep:'37540000'},itens:[{codigo:'TESTE',descricao:'ITEM FICTICIO SEM VALOR FISCAL',ncm:'85177900',unidade:'UN',quantidade:1,vlr_unit:1}],infcpl:'TESTE SEM VALOR FISCAL'};
const common={issuer,number:1,series:889,environment:2,cnf:12345678,issuedAt:'2026-12-07T18:00:00-03:00'};
const tax={csosn:'400',pisCst:'01',cofinsCst:'01',pisRate:0,cofinsRate:0,ipiCst:'53',paymentCode:'90',rtc:{cst:'410',cClassTrib:'410999',reviewed:true,nonOnerousConfirmed:true}};
test('chave tem DV, centavos são exatos e CFOP/UF divergente é rejeitado',()=>{assert.equal(accessKey({...common,cnpj:issuer.cnpj,serie:889}).length,44);assert.equal(itemCents({quantidade:.1,vlr_unit:.05}),1n);assert.throws(()=>buildNFe({...common,payload:{...payload,cfop:'6916'},tax}),/UF/);assert.throws(()=>buildNFe({...common,payload,tax:null}),/perfil/);});
test('NF-e e DPS são assinadas, referência única verifica e alteração invalida assinatura',()=>{
 mkdirSync('.build/fiscal-reference/test',{recursive:true});
 const nfe=buildNFe({...common,payload,tax});const signed=signFiscalXML(SignedXml,nfe.xml,cert,'infNFe');
 const doc=new DOMParser().parseFromString(signed,'text/xml'),node=doc.getElementsByTagName('Signature')[0],verifier=new SignedXml({publicCert:cert.certPem,getCertFromKeyInfo:()=>null});verifier.loadSignature(node);assert.equal(verifier.checkSignature(signed),true);assert.equal(verifier.checkSignature(signed.replace('ITEM FICTICIO','ITEM ALTERADO')),false);
 writeFileSync('.build/fiscal-reference/test/nfe.xml',signed);
 for(const environment of [1,2]){const dps=buildDPS({...common,series:100,environment,payload:{destinatario:'CLIENTE FICTICIO',documento:'04252011000110',descricao:'SERVICO FICTICIO SEM VALOR FISCAL',codigoServico:'140101',valor:1,percentualSimples:6}});const signedDPS=signFiscalXML(SignedXml,dps.xml,cert,'infDPS');writeFileSync('.build/fiscal-reference/test/dps-'+environment+'.xml',signedDPS);assert.match(dps.key,/^DPS\d{42}$/);}
});
