import test from 'node:test';import assert from 'node:assert/strict';
import {createDocumentMigration} from '../olv-fiscal/fiscal-migration.mjs';
import {MemoryRepository,context} from './helpers/olv-rhcs-memory.mjs';
const bytes=new Uint8Array(48);new DataView(bytes.buffer).setUint32(0,0x02014b50,true);
const file=new TextEncoder().encode('%PDF-1.7 test');
const hash=Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',file)),b=>b.toString(16).padStart(2,'0')).join('');
const doc={path:'pdf/NFE_1943_001.pdf',objectKey:'history/'+hash+'.pdf',sha256:hash,bytes:file.length};
function fixture(change={}){const repo=new MemoryRepository();repo.rows.get('GNFE').data=[{numnfe:'1943/001'}];repo.rows.get('documentIndex').data=[];let uploads=0;repo.putHistoryFile=async()=>{uploads++;};const manifest={company:'RHCS',documents:[{...doc,...change}]};const migrate=createDocumentMigration({readZip:async()=>({file:name=>name==='manifest.json'?{async:async()=>JSON.stringify(manifest)}:name===hash+'.pdf'?{async:async()=>file}:null})});return {repo,migrate,uploads:()=>uploads};}
test('atualização associa documentos somente após conferir integridade e preserva as referências',async()=>{const {repo,migrate,uploads}=fixture();const first=await migrate(repo,bytes,context());assert.equal(first.totalReferences,1);assert.equal(first.uniqueFiles,1);await migrate(repo,bytes,context());assert.equal((await repo.data('documentIndex')).length,1);assert.equal(uploads(),2);});
test('operador sem administração não pode importar documentos',async()=>{const {repo,migrate,uploads}=fixture(),ctx=context();ctx.ctx={...ctx.ctx,administrator:false};await assert.rejects(migrate(repo,bytes,ctx),error=>error.status===403);assert.equal(uploads(),0);});
test('nota inexistente e arquivo adulterado não são enviados ao armazenamento',async()=>{for(const changed of [{path:'pdf/NFE_9999_001.pdf'},{bytes:file.length+1},{sha256:'0'.repeat(64),objectKey:'history/'+'0'.repeat(64)+'.pdf'}]){const {repo,migrate,uploads}=fixture(changed);await assert.rejects(migrate(repo,bytes,context()));assert.equal(uploads(),0);assert.equal((await repo.data('documentIndex')).length,0);}});
