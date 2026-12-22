import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {photoName,photoLinks,mediaStore,storePhoto,checkItem,getFolder} from '../supabase/functions/lpu-nokia-api/drive.mjs';
import {sha256} from '../supabase/functions/expedicao-api/common.mjs';

const bytes=Uint8Array.of(255,216,255,11);
const folder={drive_id:'central',folder_id:'photos'};
const name='CSS 1234 - LowerView.jpg';
const fileId='photo-1';
const record={...folder,ref:'legacy/sample.jpg',item_id:fileId,file_name:name,bytes:bytes.length};
const entry=r=>({
  id:r.item_id,size:r.bytes,name:r.file_name,file:{mimeType:'image/jpeg'},
  parentReference:{driveId:r.drive_id,id:r.folder_id},
  '@microsoft.graph.downloadUrl':'https://example.sharepoint.com/download/'+r.item_id
});
const folderInfo={id:'photos',folder:{},parentReference:{driveId:'central'}};
test('nome da vista, CSS com zeros e histórico sem CSS',async()=>{
  assert.equal(photoName('0012',1,'TopView','image/jpeg'),'CSS 0012 - TopView.jpg');
  assert.equal(photoName('',32,'DetailView','image/png'),'ID 00000032 - DetailView.png');
  assert.equal(photoName('1234',1,'LowerView','image/jpeg'),name);
  assert.ok(!photoName('../a:b',1,'FrontView','image/webp').includes('/'));
  assert.throws(()=>photoName('123',1,'Unexpected','image/jpeg'),/PHOTO/);
  assert.deepEqual(await getFolder(async path=>{
    assert.match(decodeURIComponent(path),/00-PORTAL LIVION\/COTAÇÕES LPU NOKIA\/Fotos/);
    return folderInfo;
  }),folder);
});
test('gravação sem sobrescrita e leitura de volta antes de emitir referência',async()=>{
  let requests=0;
  const graph=async (path,options)=>{
    requests++;
    if (options?.method==='PUT') {
      assert.match(path,/conflictBehavior=fail/);
      assert.equal(options.headers['If-None-Match'],'*');
      assert.equal(options.body,bytes);
      return {id:fileId};
    }
    assert.equal(path,'/me/drive/items/'+fileId);
    return entry(record);
  };
  const verified=await storePhoto(graph,folder,record.ref,name,bytes,{fetcher:async (url,opts)=>{
    assert.equal(url,entry(record)['@microsoft.graph.downloadUrl']);
    assert.equal(opts.headers,undefined);
    return new Response(bytes);
  }});
  assert.deepEqual(verified,{...record,sha256:await sha256(bytes)});
  assert.equal(requests,2);
  await assert.rejects(storePhoto(graph,folder,record.ref,name,bytes,{
    fetcher:async()=>new Response(Uint8Array.of(255,216,255,12))
  }),/DRIVE_HASH/);
  await assert.rejects(storePhoto(async()=>{throw Error('GRAPH_409');},folder,record.ref,name,bytes),/GRAPH_409/);
  const resume=async (path,opts)=>{
    if (opts?.method==='PUT') throw Error('GRAPH_409');
    return entry(record);
  };
  const retry=await storePhoto(resume,folder,record.ref,name,bytes,{resume:true,fetcher:async()=>new Response(bytes)});
  assert.deepEqual(retry,verified);
});
test('arquivo errado, pasta diferente, tamanho alterado ou link indevido não passam pela conferência',()=>{
  for (const change of [{id:'other'},{name:'other'},{size:123},{parentReference:{driveId:'central',id:'other'}},
    {'@microsoft.graph.downloadUrl':'https://example.sharepoint.com.invalid/file'}]) {
    assert.throws(()=>checkItem({...entry(record),...change},record),/DRIVE/);
  }
});
test('lotes de até 20 fotos, resultado fora de ordem e uma vista indisponível',async()=>{
  const records=Array.from({length:79},(_,i)=>({...record,ref:String(i),item_id:'photo-'+i}));
  let calls=0;
  const graph=async(path,options)=>{
    calls++;
    assert.equal(path,'/$batch');
    const {requests}=JSON.parse(options.body);
    assert.ok(requests.length<=20);
    const responses=requests.reverse().map(({id,url})=>{
      const item=records.find(r=>url==='/me/drive/items/'+r.item_id);
      return {id,status:item.ref==='11'?404:200,body:entry(item)};
    });
    return {responses};
  };
  const links=await photoLinks(graph,records);
  assert.equal(calls,4);
  assert.equal(links.size,78);
  assert.ok(!links.has('11'));
  assert.ok(links.get('75').endsWith('/photo-75'));
  const table={select:()=>({in:async(k,keys)=>{
    assert.deepEqual(keys,['5']);
    return {data:[records[5]]};
  }})};
  const media=mediaStore({from:()=>table},graph);
  const refs=[{id:12,view:'FrontView',path:'5'},{id:16,view:'FrontView',path:'5'}];
  assert.deepEqual(await media.links(refs),refs.map(({id,view})=>({id,view,url:links.get('5')})));
  assert.deepEqual(await media.upload([],null,null,null),{});
});
test('anexo novo e nova tentativa gravam a mesma referência apenas depois da verificação',async t=>{
  const records=new Map();
  const table={
    insert:async row=>{
      if (records.has(row.ref)) return {error:{code:'23505'}};
      records.set(row.ref,row);
      return {error:null};
    },
    select:()=>({eq:(_,key)=>({maybeSingle:async()=>({data:records.get(key)})})})
  };
  let file;
  const graph=async(path,opts)=>{
    if (path.startsWith('/me/drive/root:')) return folderInfo;
    if (opts?.method==='PUT') {
      if (file) throw Error('GRAPH_409');
      const file_name=decodeURIComponent(path.split(':/')[1].split(':/content')[0].replace(/:$/,''));
      file=entry({...record,file_name});
    }
    return file;
  };
  const media=mediaStore({from:()=>table},graph);
  const attach=()=>media.upload([{view:'FrontView',bytes}],'1008',4,'sample');
  t.mock.method(globalThis,'fetch',async()=>new Response(Uint8Array.of(10)));
  await assert.rejects(attach(),/DRIVE_HASH/);
  assert.equal(records.size,0);
  t.mock.restoreAll();
  t.mock.method(globalThis,'fetch',async()=>new Response(bytes));
  const first=await attach();
  assert.ok(first.FrontView.startsWith('onedrive/'));
  assert.match(records.get(first.FrontView).file_name,/^CSS 1008 - FrontView - /);
  assert.deepEqual(await attach(),first);
  assert.equal(records.size,1);
});
test('API de produção exige permissões e não depende do bucket anterior',()=>{
  const source=readFileSync(new URL('../supabase/functions/lpu-nokia-api/index.ts',import.meta.url),'utf8');
  assert.doesNotMatch(source,/db\.storage|internal-transfer/);
  assert.ok(source.indexOf('permissions(ctx)')>0 && source.indexOf('permissions(ctx)')<source.indexOf('media.links(refs)'));
  assert.ok(source.indexOf('check(rights.edit')>0 && source.indexOf('check(rights.edit')<source.indexOf('media.upload(files'));
});
