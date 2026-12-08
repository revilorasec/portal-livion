import {verifyArchive} from './backup-format.mjs';
const dec=new TextDecoder();
export async function verifyFullBackup(file,password,onProgress){
 let inventory,manifest,source,credential=false;const storage=new Map(),sourceFiles=new Map(),tables=new Map();
 const result=await verifyArchive(file,password,{onProgress,onRecord:async({metadata:m,bytes})=>{
  if(m.name==='private/credentials.json'){const c=JSON.parse(dec.decode(bytes));if(c.company!=='RHCS'||c.certificate&&c.certificate.metadata?.cnpj!=='18979018000142')throw Error('Certificado ou empresa não corresponde à RH Comércio.');credential=true;}
  else if(m.name==='database/inventory.json')inventory=JSON.parse(dec.decode(bytes));
  else if(m.name==='database/manifest.json')manifest=JSON.parse(dec.decode(bytes));
  else if(m.name==='application/backup-release.json'){source=JSON.parse(dec.decode(bytes));source.sha256=m.sha256;}
  else if(m.name.startsWith('database/'))tables.set(m.name.slice(9,-5),JSON.parse(dec.decode(bytes)));
  else if(m.name.startsWith('storage/'))storage.set(m.name.slice(8),{bytes:m.bytes,sha256:m.sha256});
  else if(m.name.startsWith('application/'))sourceFiles.set(m.name.slice(12),{bytes:m.bytes,sha256:m.sha256});
 }});
 if(!credential||manifest?.cnpj!=='18979018000142'||manifest.schemaVersion!==1||!Array.isArray(inventory)||!Array.isArray(source?.files)||source.sha256!==manifest.sourceHash)throw Error('Faltam dados de recuperação ou a empresa/versão não corresponde.');
 for(const [name,count]of Object.entries(manifest.parts)){if(name==='inventory')continue;const rows=tables.get(name);if(!Array.isArray(rows)||rows.length!==count)throw Error('Contagem da coleção '+name+' não confere.');}
 if(tables.get('collections')?.length!==23||new Set(tables.get('collections').map(c=>c.key)).size!==23||!['DADOSEMPRESA','CLIENTES','TRANSPORTADORA','NATUREZAOP','GNFEENTRADA','PRODUTOSNFEENTRADA','GNFE','PRODUTOSNFE','SICNOVO_FORNECEDORES','SICNOVO_CLIENTETRANSP','SICNOVO_DEVITENS','SICNOVO_ROMANEIOS','SICNOVO_RASCUNHOITENS','SICNOVO_NFE_EVENTOS','classification','metadata','columnTypes','controls','entities','documentIndex','webDrafts','serviceDrafts','settings'].every(key=>tables.get('collections').some(c=>c.key===key)))throw Error('Conjunto de coleções incompleto.');
 if(String(tables.get('collections').find(r=>r.key==='DADOSEMPRESA').data?.[0]?.cnpj||'').replace(/[^0-9]/g,'')!=='18979018000142')throw Error('O cadastro da empresa não corresponde à RH Comércio.');
 if(storage.size!==inventory.length||inventory.some(i=>storage.get(i.name)?.bytes!==i.bytes))throw Error('Inventário de XMLs/PDFs incompleto.');
 if(inventory.reduce((n,i)=>n+i.bytes,0)!==manifest.storageBytes)throw Error('Tamanho do armazenamento não confere.');
 for(const i of source.files){const found=sourceFiles.get(i.path);if(found?.sha256!==i.sha256||found.bytes!==i.bytes)throw Error('Arquivo de recuperação do aplicativo não confere: '+i.path);}
 return {...result,manifest,files:inventory.length,sourceFiles:source.files.length};
}
