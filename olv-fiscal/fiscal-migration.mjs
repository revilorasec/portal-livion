import{AppError}from'./domain.mjs';import{transaction}from'./rhcs-write.mjs';import{checkWorkbookZip}from'./rhcs-romaneio.mjs';
const fail=message=>{throw new AppError(400,'MIGRATION_PACKAGE',message);};
export function createDocumentMigration({readZip}){
 return async(repo,bytes,context)=>{
  if(!context.ctx.administrator)throw new AppError(403,'FORBIDDEN','Somente o administrador pode atualizar os documentos do histórico.');
  checkWorkbookZip(bytes);const zip=await readZip(bytes),manifestEntry=zip.file('manifest.json');if(!manifestEntry)fail('Manifesto da atualização não encontrado.');
  let manifest;try{manifest=JSON.parse(await manifestEntry.async('string'));}catch{fail('Manifesto inválido.');}
  if(manifest.company!=='RHCS'||!Array.isArray(manifest.documents)||manifest.documents.length>300)fail('Pacote fora do escopo da RH Comércio.');
  const [incoming,outgoing]=await Promise.all([repo.data('GNFEENTRADA'),repo.data('GNFE')]),notes=[...incoming,...outgoing],keys=new Set(notes.map(n=>String(n.chave||''))),numbers=new Set(notes.map(n=>String(n.numnfe||'')));
  const files=new Map();
  for(const doc of manifest.documents){
   if(typeof doc.path!=='string'||doc.path.length>250||doc.path.includes('..')||doc.path.startsWith('/')||!/^history\/[0-9a-f]{64}\.(xml|pdf)$/.test(doc.objectKey||'')||!/[0-9a-f]{64}/.test(doc.sha256||''))fail('Identificação de documento inválida.');
   const ext=doc.objectKey.split('.').at(-1);if(doc.objectKey!=='history/'+doc.sha256+'.'+ext||!doc.path.toLowerCase().endsWith('.'+ext))fail('Hash ou extensão divergente.');
   const key=doc.path.match(/\d{44}/)?.[0],number=doc.path.match(/(?:RASCUNHO_)?NFE_(\d+)_(\d+)\.pdf$/i);
   if(!key&&!number||key&&!keys.has(key)||!key&&number&&!numbers.has(Number(number[1])+'/'+String(Number(number[2])).padStart(3,'0')))fail('Documento não corresponde a uma nota da cópia RHCS.');
   if(!files.has(doc.objectKey)){
    const entry=zip.file(doc.sha256+'.'+ext);if(!entry)fail('Arquivo do manifesto ausente no pacote.');const file=await entry.async('uint8array');
    if(file.byteLength!==doc.bytes)fail('Tamanho de documento divergente.');const actual=Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',file)),b=>b.toString(16).padStart(2,'0')).join('');if(actual!==doc.sha256)fail('A integridade de um documento não foi confirmada.');
    if(ext==='pdf'&&new TextDecoder().decode(file.subarray(0,5))!=='%PDF-')fail('PDF inválido.');files.set(doc.objectKey,{file,ext});
   }
  }
  for(const [key,value]of files)await repo.putHistoryFile(key,value.file,value.ext==='pdf'?'application/pdf':'application/xml');
  return transaction(repo,['documentIndex','metadata'],data=>{
   for(const doc of manifest.documents){const index=data.documentIndex.findIndex(r=>r.path===doc.path),record={path:doc.path,objectKey:doc.objectKey,sha256:doc.sha256,bytes:doc.bytes,copied:true};if(index>=0)data.documentIndex[index]=record;else data.documentIndex.push(record);}
   data.metadata.documentCount=data.documentIndex.length;data.metadata.lastDocumentSyncAt=context.now;
   return {ok:true,documents:manifest.documents.length,uniqueFiles:files.size,totalReferences:data.documentIndex.length};
  },context);
 };
}
