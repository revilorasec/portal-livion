import { readSourceRows } from './source-payload.mjs';
import { portalContext } from '../_shared/portal-context.ts';
import { createClient } from 'jsr:@supabase/supabase-js@2';
const TENANT='911e1aee-070e-421b-ae71-439f01c2263e';
const CLIENT='88cf5cba-9f67-467d-8a51-9638200bed52';
const SOURCE='https://script.google.com/macros/s/AKfycbzjKSmVCIHSPx2exz41wG42-oC-wkW6Hrzr5Axw_F2krNtjHEZH5G-j4hOLb58nSjcxyg/exec';
const ORIGINS=new Set(['https://portal.livionsolutions.com.br','https://revilorasec.github.io']);
const FIELDS=['ID','Tipo de reparo','Urgência','Onde está','SLA Claro','Dias na Livion','Nota Fiscal Claro','Data Emisão Nota fiscal','Centro','REGIONAL','UF - REGIONAL','CD','CD ou EA','Data recebimento na Livion','Part. Number','Nº de Série','Descrição','IW','CÓD. SAP','Linha LPU','Valor Reparo','BP/SGP/NS (Nº EQUIPAMENTO)','Família','Part. Number Devolvido','Nº de Série Devolvido','Fabricante da unidade','Status','Detalhe do Status','Data Expedição','Caixa','Nota fiscal retorno','Data nota fiscal de retorno','Data Entrega na Claro'];
function h(origin:string|null){return {'Access-Control-Allow-Origin':origin&&ORIGINS.has(origin)?origin:'https://portal.livionsolutions.com.br','Vary':'Origin','Access-Control-Allow-Headers':'authorization, content-type','Access-Control-Allow-Methods':'GET,OPTIONS','Content-Type':'application/json','Cache-Control':'no-store'};}
function out(origin:string|null,status:number,data:any){return new Response(JSON.stringify(data),{status,headers:h(origin)});}
function token(req:Request){const v=req.headers.get('authorization')||'';if(!v.startsWith('Bearer '))throw new Error('UNAUTHENTICATED');return v.slice(7);}
function jwt(t:string){try{return JSON.parse(atob(t.split('.')[1].replace(/-/g,'+').replace(/_/g,'/')))}catch{return {}}}
const db=createClient(Deno.env.get('SUPABASE_URL')!,Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!,{auth:{persistSession:false}});
async function who(req:Request){const ctx=await portalContext(req,'reparos-claro');const q=await db.from('portal_users').select('email,active,profile,apps,user_type,organization_key,client_key,microsoft_id').eq('email',ctx.user.email).maybeSingle();if(q.error||!q.data?.active)throw new Error('FORBIDDEN');const u=q.data;if(u.user_type==='CLIENTE'&&String(u.client_key||u.organization_key||'').toUpperCase()!=='CLARO')throw new Error('FORBIDDEN');return u;}
function safe(r:any){const o:any={};for(const k of FIELDS)o[k]=r?.[k]??'';o._entregaFormula=r?._entregaFormula===true||String(r?._entregaFormula||'').toLowerCase()==='true'||String(r?._entregaFormula||'')==='1';return o;}
Deno.serve(async req=>{const origin=req.headers.get('origin');if(req.method==='OPTIONS')return new Response(null,{status:204,headers:h(origin)});try{if(req.method!=='GET')return out(origin,405,{error:'METHOD_NOT_ALLOWED'});await who(req);const u=new URL(SOURCE);u.searchParams.set('cliente','claro');u.searchParams.set('_',String(Date.now()));const r=await fetch(u.toString(),{headers:{Accept:'application/json'},redirect:'follow'});if(!r.ok)throw new Error('SOURCE_'+r.status);const p=await r.json(),rows=readSourceRows(p);return out(origin,200,{rows:rows.map(safe),updatedAt:p.updatedAt||p.generatedAt||new Date().toISOString()});}catch(e){const m=e instanceof Error?e.message:'ERROR';return out(origin,m==='UNAUTHENTICATED'?401:m==='FORBIDDEN'?403:m.startsWith('SOURCE_')?502:500,{error:m});}});

