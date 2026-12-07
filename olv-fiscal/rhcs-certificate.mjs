import { AppError } from './domain.mjs';
import { digits } from './rhcs-model.mjs';
const fail=message=>{throw new AppError(400,'CERTIFICATE',message);};
export function parseA1(forge,bytes,password,expectedCNPJ,now=new Date()){
  if(bytes.byteLength>1024*1024)fail('Certificado acima do limite de 1 MB.');
  let container;
  try{const raw=Array.from(bytes,b=>String.fromCharCode(b)).join('');container=forge.pkcs12.pkcs12FromAsn1(forge.asn1.fromDer(raw,true),false,password);}
  catch{fail('Não foi possível abrir o A1. Confira o arquivo PFX/P12 e a senha.');}
  const keyBags=[...(container.getBags({bagType:forge.pki.oids.pkcs8ShroudedKeyBag})[forge.pki.oids.pkcs8ShroudedKeyBag]||[]),
    ...(container.getBags({bagType:forge.pki.oids.keyBag})[forge.pki.oids.keyBag]||[])];
  const privateKey=keyBags.find(b=>b.key)?.key;
  const certs=(container.getBags({bagType:forge.pki.oids.certBag})[forge.pki.oids.certBag]||[]).map(b=>b.cert).filter(Boolean);
  const certificate=certs.find(cert=>privateKey?.n?.equals(cert.publicKey?.n));
  if(!privateKey||!certificate)fail('O arquivo não contém uma chave privada A1 correspondente ao certificado.');
  if(certificate.validity.notBefore>now||certificate.validity.notAfter<=now)fail('O certificado está vencido ou ainda não está válido.');
  const findCNPJ=node=>{
    if(!node||!Array.isArray(node.value))return null;
    for(let index=0;index<node.value.length;index++){
      const item=node.value[index];
      if(item.type===forge.asn1.Type.OID){
        let oid;try{oid=forge.asn1.derToOid(item.value);}catch{}
        if(oid==='2.16.76.1.3.3'){
          const leaves=[];const walk=v=>{if(Array.isArray(v?.value))v.value.forEach(walk);else if(typeof v?.value==='string')leaves.push(v.value);};walk(node.value[index+1]);
          const result=leaves.find(value=>/^\d{14}$/.test(value));if(result)return result;
        }
      }
      const nested=findCNPJ(item);if(nested)return nested;
    }return null;
  };
  let cnpj=null;const extension=certificate.getExtension('subjectAltName');
  if(extension?.value){try{cnpj=findCNPJ(forge.asn1.fromDer(extension.value,true));}catch{}}
  if(!cnpj){const common=certificate.subject.getField('CN')?.value||'';cnpj=common.match(/(?:^|:)\s*(\d{14})\s*$/)?.[1]||null;}
  if(!cnpj||cnpj!==digits(expectedCNPJ))fail('O certificado não corresponde ao CNPJ da RH Comércio.');
  const subject=certificate.subject.getField('CN')?.value||'RH Comércio';
  return {privateKeyPem:forge.pki.privateKeyInfoToPem(forge.pki.wrapRsaPrivateKey(forge.pki.privateKeyToAsn1(privateKey))),certPem:forge.pki.certificateToPem(certificate),
    chainPem:[certificate,...certs.filter(c=>c!==certificate)].map(c=>forge.pki.certificateToPem(c)).join('\n'),
    metadata:{cnpj,titular:subject,serial:certificate.serialNumber,vencimento:certificate.validity.notAfter.toISOString().slice(0,10),
      expiresAt:certificate.validity.notAfter.toISOString(),importedAt:now.toISOString(),environment:'homologacao'}};
}
export async function certificateMetadata(repo){
  const response=await repo.request('/rest/v1/rpc/olv_rhcs_hml_cert_get',{method:'POST',body:JSON.stringify({p_metadata_only:true})});
  return response.json();
}
export async function certificateValue(repo){
  const response=await repo.request('/rest/v1/rpc/olv_rhcs_hml_cert_get',{method:'POST',body:JSON.stringify({p_metadata_only:false})});
  const value=await response.json();if(!value)throw new AppError(423,'A1_REQUIRED','Cadastre o A1 da RH Comércio na tela Certificado digital para testar a conexão de homologação.');
  if(Date.parse(value.metadata?.expiresAt)<=Date.now())throw new AppError(423,'A1_EXPIRED','O certificado web está vencido. Cadastre um A1 válido.');return value;
}

