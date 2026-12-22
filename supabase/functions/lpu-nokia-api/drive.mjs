import {centralCloud} from '../expedicao-api/cloud.mjs';
import {sha256} from '../expedicao-api/common.mjs';
import {check, photoType, views} from './policy.mjs';

const graph='https://graph.microsoft.com/v1.0';
const encode=encodeURIComponent;
export const folderPath='00-PORTAL LIVION/COTAÇÕES LPU NOKIA/Fotos';
const parts=folderPath.split('/').map(encode);
const root='/me/drive/root:/'+parts.join('/');
const folderItem=id=>'/me/drive/items/'+encode(id);
const extension={'image/jpeg':'jpg','image/png':'png','image/webp':'webp'};
const validPhoto=bytes=>check(bytes.length>0 && bytes.length<=3000000,'PHOTO');

export function photoName(css,id,view,type,suffix='') {
  check(views.includes(view) && Object.hasOwn(extension,type),'PHOTO');
  const number=String(css||'').replace(/[^a-zA-Z0-9_-]/g,'_').slice(0,64);
  const tag=number?'CSS '+number:id?'ID '+String(id).padStart(8,'0'):'Cotação';
  return tag+' - '+view+(suffix?' - '+suffix:'')+'.'+extension[type];
}

// Use the central connection via its existing server-only adapter. No delegated
// credential or authenticated Graph request is returned to the browser.
export function centralGraph(env,fetcher=fetch) {
  const key=env('SUPABASE_SERVICE_ROLE_KEY');
  const rest=async (path,options={})=>{
    check(path.startsWith('expedicao_cloud_connection?'),'DRIVE');
    const response=await fetcher(env('SUPABASE_URL')+'/rest/v1/'+path,{
      ...options,redirect:'error',signal:AbortSignal.timeout(15000),
      headers:{apikey:key,Authorization:'Bearer '+key,'Content-Type':'application/json',Prefer:'return=representation'}
    });
    check(response.ok,'DRIVE');
    return response.json();
  };
  const central=centralCloud({env,rest,fetcher});
  let pending=null,until=0;
  // Coalesce parallel refreshes within a worker, keeping the token in memory only.
  async function session() {
    if (!pending || Date.now()>until) {
      until=Date.now()+240000;
      pending=central.withDrive(async token=>async (path,options)=>fetcher(graph+path,{
        ...options,headers:{...options.headers,Authorization:'Bearer '+token},
        redirect:'error',signal:AbortSignal.timeout(25000)
      })).catch(err=>{pending=null;throw err;});
    }
    return pending;
  }
  return async function request(path,options={},missing=false) {
    check(path.startsWith('/me/drive/') || path==='/$batch','DRIVE');
    const send=await session();
    const res=await send(path,options);
    if (res.status===401) pending=null;
    if (missing && res.status===404) return null;
    if (!res.ok) throw new Error('GRAPH_'+res.status);
    return res.json();
  };
}

export function checkItem(file,target) {
  check(file?.id && file.file && file.parentReference?.driveId===target.drive_id &&
    file.parentReference?.id===target.folder_id && file.id===target.item_id &&
    file.name===target.file_name && file.size===target.bytes,'DRIVE_MISMATCH');
  const url=new URL(file['@microsoft.graph.downloadUrl']||'about:blank');
  check(url.protocol==='https:' && url.hostname.endsWith('.sharepoint.com') &&
    !url.username && !url.password && !url.port,'DRIVE_URL');
  return url.href;
}

export async function verifyBytes(file,record,fetcher=fetch) {
  const url=checkItem(file,record);
  const res=await fetcher(url,{cache:'no-store',redirect:'error',signal:AbortSignal.timeout(25000)});
  check(res.ok,'DRIVE_READ');
  const content=await res.arrayBuffer();
  check(content.byteLength===record.bytes && await sha256(content)===record.sha256,'DRIVE_HASH');
}

export async function getFolder(request) {
  const item=await request(root+'?$select=id,parentReference,folder');
  check(item.folder && item.id && item.parentReference?.driveId,'DRIVE_FOLDER');
  return {folder_id:item.id,drive_id:item.parentReference.driveId};
}

export async function storePhoto(request,folder,ref,fileName,data,{resume=false,fetcher=fetch}={}) {
  validPhoto(data);
  const mime=photoType(data);
  const base=folderItem(folder.folder_id)+':/'+encode(fileName);
  let item;
  try {
    item=await request(base+':/content?@microsoft.graph.conflictBehavior=fail',{
      method:'PUT',headers:{'Content-Type':mime,'If-None-Match':'*'},body:data
    });
  } catch (err) {
    if (!resume || !['GRAPH_409','GRAPH_412'].includes(err.message)) throw err;
    item=await request(base);
  }
  check(item?.id,'DRIVE_UPLOAD');
  const record={...folder,ref,item_id:item.id,file_name:fileName,bytes:data.length,sha256:await sha256(data)};
  const file=await request(folderItem(item.id));
  await verifyBytes(file,record,fetcher);
  return record;
}

// Graph limits each JSON batch to twenty operations. Pair responses by id, never by order.
export async function photoLinks(request,records) {
  const links=new Map();
  async function batch(rows) {
    const requests=rows.map((r,i)=>({id:String(i),method:'GET',url:folderItem(r.item_id)}));
    const result=await request('/$batch',{
      method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({requests})
    });
    for (const part of result.responses) {
      const row=rows[Number(part.id)];
      if (part.status!==200 || !row) continue;
      try {links.set(row.ref,checkItem(part.body,row));}
      catch { /* A missing or moved file must never be displayed as a different view. */ }
    }
  }
  for (let start=0;start<records.length;start+=40) {
    const batch1=batch(records.slice(start,start+20));
    const batch2=records.length>start+20?batch(records.slice(start+20,start+40)):null;
    await Promise.all([batch1,batch2]);
  }
  return links;
}

export function mediaStore(db,request) {
  const table=()=>db.from('lpu_nokia_drive_files');
  return {
    async links(refs) {
      const keys=[...new Set(refs.map(x=>x.path))];
      const {data,error}=await table().select('ref,drive_id,folder_id,item_id,file_name,bytes').in('ref',keys);
      check(!error,'DRIVE');
      const links=await photoLinks(request,data);
      return refs.map(({id,view,path})=>({id,view,url:links.get(path)}));
    },
    async upload(files,css,id,requestId) {
      if (!files.length) return {};
      const folder=await getFolder(request);
      const photos={};
      // An upload is immutable. Only verified receipts can be attached to a quotation.
      // A retry reuses its own file after verifying both the bytes and the destination.
      for (const {view,bytes} of files) {
        const type=photoType(bytes);
        const hash=await sha256(bytes);
        const version=requestId+'-'+hash.slice(0,12);
        const name=photoName(css,id,view,type,version);
        const ref='onedrive/'+version+'/'+view;
        const saved=await storePhoto(request,folder,ref,name,bytes,{resume:true});
        const {error}=await table().insert(saved);
        if (error) {
          check(error.code==='23505','DRIVE');
          const {data}=await table().select('*').eq('ref',ref).maybeSingle();
          check(data && Object.entries(saved).every(([k,v])=>data[k]===v),'CONFLICT');
        }
        photos[view]=ref;
      }
      return photos;
    }
  };
}
