import { createClient } from 'jsr:@supabase/supabase-js@2';
import { portalContext } from '../_shared/portal-context.ts';
import { APP, check, permissions, views, validId, normalize, photoType } from './policy.mjs';

const db = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!,
  { auth: { persistSession: false } });
const bucket = db.storage.from('lpu-nokia');
const fields = 'id,css,due,pn,description,maker,photos,tim,discount,price,sent,approved,notes,revision';
const origins = ['https://portal.livionsolutions.com.br', 'https://revilorasec.github.io'];
const status: Record<string,number> = {
  UNAUTHENTICATED:401, FORBIDDEN:403, AUTH_UNAVAILABLE:503, INVALID:400,
  PHOTO:400, CONFLICT:409, NOT_FOUND:404, SERVER_ERROR:500
};
const table = () => db.from('lpu_nokia');
function unwrap(result:any) {
  if (result.error) throw new Error(result.error.code === '23505' ? 'CONFLICT' : 'SERVER_ERROR');
  return result.data;
}
function summary(row:any) {
  return { ...row, photos:views.filter(v => row.photos[v]) };
}
async function one(id:number) {
  const row = unwrap(await table().select(fields).eq('id',validId(id)).maybeSingle());
  check(row, 'NOT_FOUND');
  return row;
}
async function audit(actor_email:string, action:string, id:number) {
  const {error} = await db.from('access_audit').insert({actor_email,action:APP+'.'+action,target:String(id),detail:{}});
  if (error) console.error('lpu-audit', error.code);
}

async function save(request:Request, rights:any, actor:string) {
  check(rights.edit, 'FORBIDDEN');
  check(Number(request.headers.get('content-length') || 0) < 13000000,'PHOTO');
  const form = await request.formData();
  const raw = JSON.parse(String(form.get('record')));
  check(typeof raw.request === 'string' && /^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/i.test(raw.request));
  const previous = unwrap(await table().select(fields).eq('request_id',raw.request).maybeSingle());
  if (previous) return summary(previous);
  const old = raw.id == null ? null : await one(raw.id);
  if (old) check(raw.revision === old.revision,'CONFLICT');
  const values = normalize(raw,rights,old);
  const reuse = raw.reuse ? await one(raw.reuse) : null;
  if (reuse) check(reuse.pn.trim().toUpperCase() === values.pn.toUpperCase());
  const photos:Record<string,string> = {};
  const staged:string[] = [];
  try {
    for (const view of views) {
      const file = form.get(view);
      const mode = raw.photos?.[view];
      if (file instanceof File) {
        check(file.size > 0 && file.size <= 3000000, 'PHOTO');
        const bytes = new Uint8Array(await file.arrayBuffer());
        const contentType = photoType(bytes);
        const path = 'uploads/' + crypto.randomUUID() + '.' + contentType.split('/')[1];
        unwrap(await bucket.upload(path,bytes,{contentType,upsert:false}));
        photos[view] = path;
        staged.push(path);
      } else if (mode === 'keep' || mode === 'reuse') {
        const path = (mode === 'keep' ? old : reuse)?.photos[view];
        check(path,'CONFLICT');
        photos[view] = path;
      } else check(mode === 'empty');
    }
  } catch (err) {
    if (staged.length) await bucket.remove(staged);
    throw err;
  }
  const payload = {...values, photos, request_id:raw.request, updated_by:actor};
  const query = old ? table().update(payload).eq('id',old.id).eq('revision',old.revision) : table().insert(payload);
  const result = await query.select(fields).maybeSingle();
  if (result.error || !result.data) {
    // A response may be lost after commit. Never delete an object on an uncertain write.
    const confirmed = unwrap(await table().select(fields).eq('request_id',raw.request).maybeSingle());
    if (confirmed) return summary(confirmed);
    if (!result.error && staged.length) await bucket.remove(staged);
    unwrap(result);
    throw new Error('CONFLICT');
  }
  await audit(actor,old?'editar':'criar',result.data.id);
  return summary(result.data);
}

Deno.serve(async request => {
  const origin = request.headers.get('origin') || '';
  const headers = {
    'Access-Control-Allow-Origin':origins.includes(origin) ? origin : origins[0],
    'Access-Control-Allow-Headers':'authorization, content-type',
    'Access-Control-Allow-Methods':'GET, POST, OPTIONS', 'Cache-Control':'no-store',
    'X-Content-Type-Options':'nosniff', Vary:'Origin'
  };
  const json = (data:unknown, code=200) => Response.json(data,{headers,status:code});
  if (request.method === 'OPTIONS') return new Response(null,{status:204,headers});
  try {
    check(!origin || origins.includes(origin),'FORBIDDEN');
    const ctx = await portalContext(request,APP);
    const rights = permissions(ctx);
    const route = new URL(request.url).pathname.split('/').pop();
    if (request.method === 'GET' && route === 'list') {
      const rows:any[] = [];
      for (let start=0; ; start+=500) {
        const page = unwrap(await table().select(fields).order('id').range(start,start+499));
        rows.push(...page.map(summary));
        if (page.length < 500) break;
      }
      return json({rights,rows});
    }
    if (request.method === 'POST') {
      if (route === 'save') return json(await save(request,rights,ctx.user.email));
      if (route === 'access') {
        check(rights.access,'FORBIDDEN');
        const id = validId((await request.json()).id);
        const data = unwrap(await db.rpc('lpu_nokia_access',{item_id:id}));
        await audit(ctx.user.email,'acesso',id);
        return json(data || {});
      }
      if (route === 'photos') {
        const {ids} = await request.json();
        check(Array.isArray(ids) && ids.length > 0 && ids.length <= 20);
        const items = unwrap(await table().select('id,photos').in('id',ids.map(validId)));
        const refs = items.flatMap((r:any) => views.filter(v=>r.photos[v]).map(view=>({id:r.id,view,path:r.photos[view]})));
        if (!refs.length) return json([]);
        const paths = [...new Set<string>(refs.map((x:any)=>x.path))];
        const signed = unwrap(await bucket.createSignedUrls(paths,180));
        return json(refs.map((x:any)=>({id:x.id,view:x.view,url:signed.find((p:any)=>p.path===x.path)?.signedUrl})));
      }
    }
    return json({error:'NOT_FOUND'},404);
  } catch (err) {
    const code = err instanceof SyntaxError ? 'INVALID' :
      (err instanceof Error && Object.hasOwn(status,err.message) ? err.message : 'SERVER_ERROR');
    return json({error:code},status[code]);
  }
});
