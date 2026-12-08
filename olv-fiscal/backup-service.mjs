import {AppError,allowed} from './domain.mjs';
import {validateHeader,importKey,unb64,b64,sealRecord,safeName} from './backup-format.mjs';
const parts=['collections','fiscal_sequences','fiscal_documents','fiscal_actions','fiscal_events','audit','catalog','inventory','manifest'];
const fail=(message,status=400)=>{throw new AppError(status,'BACKUP',message);};
const admin=ctx=>{if(!ctx.administrator||!allowed(ctx,'RHCS','exportar'))fail('Somente o administrador da RH Comércio pode gerar e recuperar o backup completo.',403);};
const rpc=async(repo,name,body)=>(await repo.request('/rest/v1/rpc/'+name,{method:'POST',body:JSON.stringify(body)})).json();
const getJob=async(repo,id,ctx)=>{admin(ctx);if(!/^[0-9a-f-]{36}$/i.test(id))fail('Identificador inválido.');const [job]=await(await repo.request('/rest/v1/olv_rhcs_backup_jobs?id=eq.'+id+'&select=*')).json();if(!job||job.actor!==ctx.user.email||Date.parse(job.expires_at)<Date.now())fail('O preparo deste backup expirou. Inicie um novo backup.',404);return job;};
const getPart=async(repo,id,name)=>{if(!parts.includes(name)&&!/^collection\.[A-Za-z_]+$/.test(name))fail('Parte de backup inválida.');const [part]=await(await repo.request('/rest/v1/olv_rhcs_backup_parts?job_id=eq.'+id+'&name=eq.'+name+'&select=data')).json();if(!part)fail('O preparo deste backup não está mais disponível. Inicie outro backup.',410);return part.data;};
export function createBackupService(){
 return {
  async read(repo,path,params,ctx){
   admin(ctx);
   if(path==='/api/backups')return {jobs:await(await repo.request('/rest/v1/olv_rhcs_backup_jobs?select=id,created_at,status,summary&order=created_at.desc&limit=10')).json()};
   const match=path.match(/^\/api\/backups\/([0-9a-f-]{36})\/parte\/([a-z_.]+)$/i);if(!match)return undefined;
   await getJob(repo,match[1],ctx);return getPart(repo,match[1],match[2]);
  },
  async write(repo,path,req,bytes,context){
   admin(context.ctx);let body;try{body=JSON.parse(new TextDecoder().decode(bytes));}catch{fail('Solicitação de backup inválida.');}
   if(path==='/api/backups/preparar'){
    let header,key;try{header=validateHeader(body.header);key=await importKey(unb64(body.key));}catch{fail('Proteção criptográfica do backup inválida.');}
    if(!/^[0-9a-f]{64}$/.test(body.sourceHash||''))fail('A versão do aplicativo não foi conferida. Atualize o portal.');
    const certificate=await rpc(repo,'olv_rhcs_hml_cert_get',{p_metadata_only:false}),transport=await rpc(repo,'olv_rhcs_nfse_transport_get',{p_metadata_only:false});
    const credentialFrame=b64(await sealRecord(key,header,0,{kind:'credentials',name:'private/credentials.json'},new TextEncoder().encode(JSON.stringify({company:'RHCS',certificate,transport}))));
    // Only ciphertext is persisted. Neither password nor derived key is logged/stored.
    const summary=await rpc(repo,'olv_rhcs_backup_capture',{p_id:header.id,p_actor:context.actor,p_header:header,p_credential_frame:credentialFrame,p_source_hash:body.sourceHash});
    return {id:header.id,header,credentialFrame,summary,parts};
   }
   const match=path.match(/^\/api\/backups\/([0-9a-f-]{36})\/(links|concluir|falhou)$/i);if(!match)return undefined;
   const job=await getJob(repo,match[1],context.ctx);
   if(match[2]==='links'){
    if(!Array.isArray(body.paths)||!body.paths.length||body.paths.length>100)fail('Peça de 1 a 100 arquivos por vez.');
    const inventory=await getPart(repo,job.id,'inventory'),names=new Set(inventory.map(i=>i.name));
    if(body.paths.some(name=>{safeName(name);return !names.has(name);}))fail('Um arquivo não pertence ao inventário deste backup.',403);
    const links=await(await repo.request('/storage/v1/object/sign/olv-rhcs-hml',{method:'POST',body:JSON.stringify({expiresIn:600,paths:body.paths})})).json();
    return {links:links.map(l=>({path:l.path,url:l.signedURL?new URL('/storage/v1'+l.signedURL,repo.url).href:null,error:!!l.error}))};
   }
   if(match[2]==='concluir'){
    if(body.files!==job.summary.parts.inventory||body.storageBytes!==job.summary.storageBytes||!Number.isSafeInteger(body.archiveBytes)||body.archiveBytes<100||!/^[0-9a-f]{64}$/.test(body.archiveHash||''))fail('O inventário não confere. O backup não foi marcado como concluído.');
    const status=body.verified===true?'VERIFICADO':'GERADO';
    await repo.request('/rest/v1/olv_rhcs_backup_jobs?id=eq.'+job.id,{method:'PATCH',body:JSON.stringify({status,summary:{...job.summary,archiveBytes:body.archiveBytes,archiveHash:body.archiveHash,verifiedAt:body.verified?context.now:null}})});
    await repo.request('/rest/v1/olv_rhcs_backup_parts?job_id=eq.'+job.id,{method:'DELETE'});return {ok:true,status};
   }
   await repo.request('/rest/v1/olv_rhcs_backup_jobs?id=eq.'+job.id,{method:'PATCH',body:JSON.stringify({status:'FALHOU'})});return {ok:true};
  },
 };
}
