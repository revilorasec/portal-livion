import { createClient } from 'jsr:@supabase/supabase-js@2';

const db=createClient(Deno.env.get('SUPABASE_URL')!,Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!,{auth:{persistSession:false}});
const TENANT='911e1aee-070e-421b-ae71-439f01c2263e';
const CLIENT='88cf5cba-9f67-467d-8a51-9638200bed52';
const APP='despesas-reembolsos';
const ORIGINS=new Set(['https://portal.livionsolutions.com.br','https://revilorasec.github.io','http://localhost:3000','http://localhost:5173']);

function headers(origin:string|null){return {'Access-Control-Allow-Origin':origin&&ORIGINS.has(origin)?origin:'https://portal.livionsolutions.com.br','Vary':'Origin','Access-Control-Allow-Headers':'authorization,content-type','Access-Control-Allow-Methods':'GET,POST,OPTIONS','content-type':'application/json','cache-control':'no-store'}}
function reply(origin:string|null,status:number,data:unknown){return new Response(JSON.stringify(data),{status,headers:headers(origin)})}
function jwt(token:string){try{return JSON.parse(atob(token.split('.')[1].replace(/-/g,'+').replace(/_/g,'/')))}catch{return{}}}

async function auth(req:Request){
  const token=(req.headers.get('authorization')||'').replace(/^Bearer\s+/i,'');
  const c=jwt(token);
  if(!token||c.tid!==TENANT||(c.azp!==CLIENT&&c.appid!==CLIENT))throw Error('UNAUTHORIZED');
  const g=await fetch('https://graph.microsoft.com/v1.0/me?$select=id,displayName,mail,userPrincipalName',{headers:{authorization:`Bearer ${token}`}});
  if(!g.ok)throw Error('UNAUTHORIZED');
  const me=await g.json(),email=String(me.mail||me.userPrincipalName||'').trim().toLowerCase();
  let q=await db.from('portal_users').select('*').eq('microsoft_id',String(me.id)).maybeSingle();
  if(!q.data)q=await db.from('portal_users').select('*').ilike('email',email).maybeSingle();
  const u=q.data,admin=u?.profile==='ADMINISTRADOR',apps=Array.isArray(u?.apps)?u.apps:[];
  if(!u?.active||String(u.user_type||'').toUpperCase()!=='INTERNO')throw Error('FORBIDDEN');
  if(!admin&&!apps.includes(APP))throw Error('FORBIDDEN');
  return {u,email,admin,actions:Array.isArray(u.actions)?u.actions:[],companies:Array.isArray(u.companies)?u.companies:[]};
}
const can=(a:any,k:string)=>a.admin||a.actions.includes(k);

async function companiesFor(a:any){
  if(a.admin){const r=await db.from('expense_companies').select('company_key').eq('active',true);if(r.error)throw r.error;return (r.data||[]).map((x:any)=>x.company_key)}
  const r=await db.from('expense_user_company_roles').select('company_key').eq('portal_user_id',a.u.id).eq('active',true);
  if(r.error)throw r.error;
  const role=(r.data||[]).map((x:any)=>x.company_key),allowed=[...new Set([...(a.companies||[]),...role])];
  const ec=await db.from('expense_companies').select('company_key').eq('active',true).in('company_key',allowed.length?allowed:['__NONE__']);
  if(ec.error)throw ec.error;return (ec.data||[]).map((x:any)=>x.company_key);
}
async function assertCompany(a:any,key:string){if(!(await companiesFor(a)).includes(key))throw Error('FORBIDDEN_COMPANY')}

async function eligibleUsers(a:any){
  const q=await db.from('portal_users').select('id,email,name,profile,active,user_type,entity_key,apps,companies').eq('active',true).eq('user_type','INTERNO').in('profile',['SOCIO','ADMINISTRADOR']).order('name');
  if(q.error)throw q.error;
  const rows=(q.data||[]).filter((u:any)=>u.profile==='ADMINISTRADOR'||(Array.isArray(u.apps)&&u.apps.includes(APP)));
  return {users:rows.map((u:any)=>a.admin||String(u.id)===String(a.u.id)?({id:u.id,email:u.email,name:u.name,profile:u.profile,entity_key:u.entity_key,companies:u.companies||[]}):({id:u.id,name:u.name}))};
}

async function createSchedule(a:any,b:any){
  if(!can(a,'despesas.criar'))throw Error('FORBIDDEN');
  const expenseId=String(b.expense_id||''),count=Number(b.installment_count),first=String(b.first_due_date||'');
  if(!expenseId||!Number.isInteger(count)||count<2||count>36||!/^\d{4}-\d{2}-\d{2}$/.test(first))throw Error('INVALID_SCHEDULE');
  const e=await db.from('expense_expenses').select('expense_id,company_key,paid_by_user_id,status').eq('expense_id',expenseId).maybeSingle();
  if(e.error||!e.data)throw Error('EXPENSE_NOT_FOUND');
  await assertCompany(a,e.data.company_key);
  if(!a.admin&&Number(e.data.paid_by_user_id)!==Number(a.u.id))throw Error('FORBIDDEN');
  if(!['RASCUNHO','AJUSTE_SOLICITADO','ENVIADA_PARA_APROVACAO','EM_ANALISE','AGUARDANDO_REEMBOLSO','APROVADA'].includes(e.data.status))throw Error('INVALID_STATUS');
  const r=await db.rpc('expense_create_payment_schedule',{p_expense_id:expenseId,p_installment_count:count,p_first_due_date:first});
  if(r.error)throw r.error;
  await db.from('expense_audit').insert({company_key:e.data.company_key,entity_type:'PAYMENT_SCHEDULE',entity_id:expenseId,actor_user_id:a.u.id,actor_email:a.email,action:'CREATE_OR_REPLACE',new_values:{installment_count:count,first_due_date:first},request_id:String(b.request_id||crypto.randomUUID())});
  return {ok:true,schedule:r.data||[]};
}

async function agenda(a:any,u:URL){
  if(!can(a,'despesas.visualizar')&&!can(a,'despesas.criar')&&!can(a,'despesas.reembolsar')&&!can(a,'despesas.aprovar'))throw Error('FORBIDDEN');
  const cs=await companiesFor(a);let q=db.from('expense_payment_schedule').select('*,expense_expenses!inner(description,status,requested_amount,approved_amount,vendor_name,incurred_at)').in('company_key',cs).order('due_date').order('installment_number').limit(5000);
  const company=u.searchParams.get('company');if(company){await assertCompany(a,company);q=q.eq('company_key',company)}
  const from=u.searchParams.get('from'),to=u.searchParams.get('to'),status=u.searchParams.get('status');
  if(from)q=q.gte('due_date',from);if(to)q=q.lte('due_date',to);if(status)q=q.eq('status',status);
  const person=u.searchParams.get('person');if(person&&!a.admin&&person!==String(a.u.id))throw Error('FORBIDDEN_PERSON');if(person)q=q.eq('payee_user_id',person);if(!a.admin)q=q.eq('payee_user_id',a.u.id);
  const r=await q;if(r.error)throw r.error;return {agenda:r.data||[]};
}

Deno.serve(async(req)=>{
  const origin=req.headers.get('origin');
  if(req.method==='OPTIONS')return new Response(null,{status:204,headers:headers(origin)});
  try{
    const a=await auth(req),url=new URL(req.url),base='/expenses-schedule-api',i=url.pathname.indexOf(base),path=i>=0?url.pathname.slice(i+base.length)||'/':'/';
    if(path==='/health'&&req.method==='GET')return reply(origin,200,{ok:true,service:'expenses-schedule-api',version:1});
    if(path==='/eligible-users'&&req.method==='GET')return reply(origin,200,await eligibleUsers(a));
    if(path==='/agenda'&&req.method==='GET')return reply(origin,200,await agenda(a,url));
    if(path==='/schedule'&&req.method==='POST')return reply(origin,200,await createSchedule(a,await req.json()));
    return reply(origin,404,{error:'NOT_FOUND'});
  }catch(e){const m=String((e as any)?.message||e),status=m.includes('UNAUTHORIZED')?401:m.includes('FORBIDDEN')?403:m.includes('NOT_FOUND')?404:400;console.error(e);return reply(origin,status,{error:m})}
});
