// Portable encrypted archive. Every record and the final inventory are authenticated.
const enc=new TextEncoder(),dec=new TextDecoder('utf-8',{fatal:true});
export const MAGIC=enc.encode('OLV-RHCS-BACKUP\n');
export const KDF_ITERATIONS=310000;
export const b64=bytes=>{let s='';for(let i=0;i<bytes.length;i+=16384)s+=String.fromCharCode(...bytes.subarray(i,i+16384));return btoa(s);};
export const unb64=value=>Uint8Array.from(atob(value),c=>c.charCodeAt(0));
export const hash=async bytes=>Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',bytes)),v=>v.toString(16).padStart(2,'0')).join('');
const lengthBytes=n=>{const v=new Uint8Array(4);new DataView(v.buffer).setUint32(0,n);return v;};
const join=(...arrays)=>{const result=new Uint8Array(arrays.reduce((n,a)=>n+a.length,0));let offset=0;for(const a of arrays){result.set(a,offset);offset+=a.length;}return result;};
export function newHeader(){return {format:'OLV-RHCS-FULL',version:1,id:crypto.randomUUID(),createdAt:new Date().toISOString(),cipher:'AES-256-GCM',kdf:'PBKDF2-SHA256',iterations:KDF_ITERATIONS,salt:b64(crypto.getRandomValues(new Uint8Array(16)))};}
export function validateHeader(h){if(h?.format!=='OLV-RHCS-FULL'||h.version!==1||h.cipher!=='AES-256-GCM'||h.kdf!=='PBKDF2-SHA256'||h.iterations!==KDF_ITERATIONS||!/^\w{8}-\w{4}-4\w{3}-[89ab]\w{3}-\w{12}$/i.test(h.id||'')||unb64(h.salt).length!==16)throw Error('Formato de backup inválido ou não suportado.');return h;}
export function encodeHeader(h){validateHeader(h);const bytes=enc.encode(JSON.stringify(h));return join(MAGIC,lengthBytes(bytes.length),bytes);}
export async function deriveKey(password,header){validateHeader(header);const input=await crypto.subtle.importKey('raw',enc.encode(password),'PBKDF2',false,['deriveKey']);return crypto.subtle.deriveKey({name:'PBKDF2',salt:unb64(header.salt),iterations:header.iterations,hash:'SHA-256'},input,{name:'AES-GCM',length:256},true,['encrypt','decrypt']);}
export async function importKey(raw){if(raw.length!==32)throw Error('Chave de backup inválida.');return crypto.subtle.importKey('raw',raw,'AES-GCM',true,['encrypt','decrypt']);}
export async function exportKey(key){return b64(new Uint8Array(await crypto.subtle.exportKey('raw',key)));}
const aad=(header,index)=>enc.encode(JSON.stringify(header)+'|'+index);
export function safeName(name){if(typeof name!=='string'||name.length>600||name.startsWith('/')||name.includes('\\')||name.split('/').some(p=>!p||p==='.'||p==='..')||/[\x00-\x1f]/.test(name))throw Error('Nome de arquivo inválido no backup.');return name;}
export async function sealRecord(key,header,index,metadata,bytes){
  safeName(metadata.name);const meta=enc.encode(JSON.stringify({...metadata,bytes:bytes.length,sha256:await hash(bytes)})),plain=join(lengthBytes(meta.length),meta,bytes),iv=crypto.getRandomValues(new Uint8Array(12));
  const cipher=new Uint8Array(await crypto.subtle.encrypt({name:'AES-GCM',iv,additionalData:aad(header,index)},key,plain));return join(lengthBytes(iv.length+cipher.length),iv,cipher);
}
export async function openRecord(key,header,index,frame){
  const size=new DataView(frame.buffer,frame.byteOffset,4).getUint32(0);if(size!==frame.length-4||size<32||size>64*1024*1024)throw Error('Parte incompleta ou inválida no backup.');
  let plain;try{plain=new Uint8Array(await crypto.subtle.decrypt({name:'AES-GCM',iv:frame.subarray(4,16),additionalData:aad(header,index)},key,frame.subarray(16)));}catch{throw Error('Senha incorreta ou backup danificado.');}
  const metaSize=new DataView(plain.buffer,plain.byteOffset,4).getUint32(0);if(metaSize>32768||4+metaSize>plain.length)throw Error('Metadados inválidos no backup.');
  const metadata=JSON.parse(dec.decode(plain.subarray(4,4+metaSize))),bytes=plain.subarray(4+metaSize);safeName(metadata.name);
  if(metadata.bytes!==bytes.length||metadata.sha256!==await hash(bytes))throw Error('A integridade de um arquivo não foi confirmada.');return {metadata,bytes};
}
export async function readHeader(file){
  const start=new Uint8Array(await file.slice(0,MAGIC.length+4).arrayBuffer());if(start.length!==MAGIC.length+4||!MAGIC.every((v,i)=>start[i]===v))throw Error('Selecione um backup completo .olvbackup.');
  const n=new DataView(start.buffer).getUint32(MAGIC.length);if(n>4096||n<50)throw Error('Cabeçalho inválido.');const offset=MAGIC.length+4+n,header=validateHeader(JSON.parse(dec.decode(new Uint8Array(await file.slice(MAGIC.length+4,offset).arrayBuffer()))));return {header,offset};
}
export async function verifyArchive(file,password,{onRecord,onProgress}={}){
  const {header,offset:start}=await readHeader(file),key=await deriveKey(password,header),hashes=[],names=new Set();let offset=start,index=0,summary=null;
  while(offset<file.size){
    const prefix=new Uint8Array(await file.slice(offset,offset+4).arrayBuffer());if(prefix.length!==4)throw Error('Backup interrompido: falta o encerramento.');const size=new DataView(prefix.buffer).getUint32(0);if(size<32||size>64*1024*1024||offset+4+size>file.size)throw Error('Backup incompleto ou inválido.');
    const frame=new Uint8Array(await file.slice(offset,offset+4+size).arrayBuffer()),record=await openRecord(key,header,index,frame);offset+=frame.length;
    if(record.metadata.kind==='complete'){
      summary=JSON.parse(dec.decode(record.bytes));if(offset!==file.size||summary.id!==header.id||JSON.stringify(summary.hashes)!==JSON.stringify(hashes)||summary.records!==index)throw Error('O inventário final do backup não confere.');
    }else{
      if(summary||names.has(record.metadata.name))throw Error('Arquivo duplicado ou fora de ordem.');names.add(record.metadata.name);hashes.push(await hash(frame));await onRecord?.(record,{index,frame,header,key});
    }
    index++;onProgress?.({bytes:offset,total:file.size,records:index});
  }
  if(!summary||!names.has('private/credentials.json')||!names.has('database/inventory.json')||!names.has('database/collections.json'))throw Error('Backup incompleto: faltam componentes essenciais.');
  return {header,summary,records:names.size,bytes:file.size};
}
export class ArchiveWriter{
  constructor(sink,header,key){this.sink=sink;this.header=header;this.key=key;this.hashes=[];this.index=0;this.bytes=0;this.names=new Set();}
  async start(){await this.write(encodeHeader(this.header));}
  async write(bytes){await this.sink.write(bytes);this.bytes+=bytes.length;}
  async sealed(frame,name){safeName(name);if(this.names.has(name))throw Error('Componente repetido no backup.');this.names.add(name);await this.write(frame);this.hashes.push(await hash(frame));this.index++;}
  async add(metadata,bytes){await this.sealed(await sealRecord(this.key,this.header,this.index,metadata,bytes),metadata.name);}
  async finish(details){const summary={...details,id:this.header.id,records:this.index,hashes:this.hashes};await this.write(await sealRecord(this.key,this.header,this.index,{kind:'complete',name:'complete.json'},enc.encode(JSON.stringify(summary))));await this.sink.close();return summary;}
}
