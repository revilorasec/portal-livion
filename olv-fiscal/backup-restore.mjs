// Node.js 22+. No third-party dependencies. Never supplies a production signing
// or transmission endpoint; restoration only accepts an EMPTY RHCS installation.
import {openAsBlob} from 'node:fs';
import {mkdir,readdir,writeFile} from 'node:fs/promises';
import {resolve,sep,dirname} from 'node:path';
import {pathToFileURL} from 'node:url';
import {verifyArchive,safeName} from './backup-format.mjs';
import {verifyFullBackup} from './backup-verify.mjs';
const decoder=new TextDecoder();
export const TABLES={collections:'olv_rhcs_hml_collections',fiscal_sequences:'olv_rhcs_fiscal_sequences',fiscal_documents:'olv_rhcs_fiscal_documents',fiscal_actions:'olv_rhcs_fiscal_actions',fiscal_events:'olv_rhcs_fiscal_events',audit:'olv_rhcs_hml_audit'};
export async function emptyTarget(request){for(const table of Object.values(TABLES)){const data=await request('/rest/v1/'+table+'?select=*&limit=1');if(!Array.isArray(data)||data.length)throw Error('RESTORE_TARGET_NOT_EMPTY: a base de destino contém dados. Nenhuma nota será sobrescrita.');}}
export async function restore(file,password,request,log=()=>{}){
 const checked=await verifyFullBackup(file,password);await emptyTarget(request);
 let bucket;try{bucket=await request('/storage/v1/bucket/olv-rhcs-hml');}catch(error){if(error.status!==404)throw error;bucket=await request('/storage/v1/bucket',{method:'POST',json:{id:'olv-rhcs-hml',name:'olv-rhcs-hml',public:false}});}
 if(bucket.public===true)throw Error('O bucket de destino deve ser privado.');
 const objects=await request('/storage/v1/object/list/olv-rhcs-hml',{method:'POST',json:{limit:1,offset:0,prefix:''}});if(objects.length)throw Error('RESTORE_STORAGE_NOT_EMPTY: o armazenamento de destino contém arquivos.');
 const tables={};let credentials,count=0;
 await verifyArchive(file,password,{onRecord:async({metadata,bytes})=>{
  if(metadata.name==='private/credentials.json')credentials=JSON.parse(decoder.decode(bytes));
  else if(metadata.name.startsWith('database/')&&!['database/manifest.json','database/inventory.json'].includes(metadata.name))tables[metadata.name.slice(9,-5)]=JSON.parse(decoder.decode(bytes));
  else if(metadata.name.startsWith('storage/')){const name=safeName(metadata.name.slice(8));await request('/storage/v1/object/olv-rhcs-hml/'+name.split('/').map(encodeURIComponent).join('/'),{method:'POST',bytes,headers:{'Content-Type':metadata.mime||'application/octet-stream','x-upsert':'false'}});count++;if(count%100===0)log('Arquivos recuperados: '+count+' / '+checked.files);}
 }});
 // Database function repeats the empty guard under exclusive locks, and commits
 // all relational data atomically. Existing ledger effects are preserved exactly.
 const result=await request('/rest/v1/rpc/olv_rhcs_backup_restore_database',{method:'POST',json:{p_tables:tables}});
 await request('/rest/v1/rpc/olv_rhcs_backup_restore_credentials',{method:'POST',json:{p_value:credentials}});
 if(count!==checked.files)throw Error('A quantidade de arquivos recuperados não confere.');
 log('Recuperação concluída: '+count+' arquivos. Confira a numeração e as configurações antes de liberar emissão.');return result;
}
async function password(){if(process.env.OLV_BACKUP_PASSWORD)return process.env.OLV_BACKUP_PASSWORD;if(!process.stdin.isTTY)throw Error('Informe a senha em OLV_BACKUP_PASSWORD ou execute em terminal interativo.');process.stdout.write('Senha do backup: ');process.stdin.setRawMode(true);process.stdin.setEncoding('utf8');process.stdin.resume();return new Promise((resolve,reject)=>{let value='';const listener=chunk=>{for(const c of chunk){if(c==='\u0003'){cleanup();reject(Error('Cancelado.'));return;}if(c==='\r'||c==='\n'){cleanup();resolve(value);return;}if(c==='\u007f'||c==='\b')value=value.slice(0,-1);else if(c>=' ')value+=c;}};const cleanup=()=>{process.stdin.off('data',listener);process.stdin.setRawMode(false);process.stdin.pause();process.stdout.write('\n');};process.stdin.on('data',listener);});}
async function main(){
 const [mode,path,destination]=process.argv.slice(2);if(!['--verify','--extract','--restore'].includes(mode)||!path)throw Error('Uso: node backup-restore.mjs --verify arquivo.olvbackup | --extract arquivo.olvbackup pasta-vazia | --restore arquivo.olvbackup --confirm-empty-target');
 const file=await openAsBlob(resolve(path)),secret=await password(),checked=await verifyFullBackup(file,secret);console.log('Backup completo e íntegro: RH Comércio · '+checked.files+' arquivos fiscais · '+checked.manifest.parts.collections+' coleções.');
 if(mode==='--verify')return;
 if(mode==='--extract'){
  if(!destination)throw Error('Informe uma pasta vazia.');const root=resolve(destination);await mkdir(root,{recursive:true});if((await readdir(root)).length)throw Error('A pasta de extração deve estar vazia.');
  await verifyArchive(file,secret,{onRecord:async({metadata,bytes})=>{if(metadata.name.startsWith('private/'))return;safeName(metadata.name);const target=resolve(root,...metadata.name.split('/'));if(!target.startsWith(root+sep))throw Error('Caminho de extração inválido.');await mkdir(dirname(target),{recursive:true});await writeFile(target,bytes,{flag:'wx'});}});console.log('Dados e código extraídos. O A1 continua somente no backup criptografado.');return;
 }
 if(destination!=='--confirm-empty-target')throw Error('Use --confirm-empty-target para confirmar uma instalação vazia.');
 const url=new URL(process.env.SUPABASE_URL||''),key=process.env.SUPABASE_SERVICE_ROLE_KEY;if(url.protocol!=='https:'||!url.hostname.endsWith('.supabase.co')||!key)throw Error('Configure SUPABASE_URL HTTPS e SUPABASE_SERVICE_ROLE_KEY do destino. Não use a chave pública.');
 const request=async(path,options={})=>{const response=await fetch(new URL(path,url),{method:options.method||'GET',headers:{Authorization:'Bearer '+key,apikey:key,'Content-Type':'application/json',...options.headers},body:options.bytes??(options.json?JSON.stringify(options.json):undefined),redirect:'error'});if(!response.ok){const error=Error('Falha na recuperação (HTTP '+response.status+'). Não houve transmissão fiscal.');error.status=response.status;throw error;}return response.status===204?null:response.json();};
 await restore(file,secret,request,console.log);
}
if(process.argv[1]&&import.meta.url===pathToFileURL(resolve(process.argv[1])).href)main().catch(error=>{console.error(error.message);process.exitCode=1;});
