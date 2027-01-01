import { connection } from '../conferencia/conexao.mjs';
import { stockEvents } from '../conferencia/estoque.mjs';
import { compareEvents } from '../conferencia/conciliar.mjs';
import { mount } from './painel.mjs';

const workspace=document.getElementById('workspace');
const title=document.querySelector('.mast h1');
const label=title.textContent;
const nav=document.createElement('nav');
nav.id='hmlModulos';
nav.setAttribute('aria-label','Aplicativos em homologação');
nav.innerHTML='<button type="button" aria-controls="workspace" aria-pressed="true">Reparos</button><button type="button" aria-controls="conferencia" aria-pressed="false">Conferência de componentes</button>';
const [back,open]=nav.children;
const view=document.createElement('section');
view.id='conferencia';
view.hidden=true;
view.setAttribute('aria-label','Controle de Estoque');
const shadow=view.attachShadow({mode:'open'});
const link=document.createElement('link');
link.rel='stylesheet';
link.href=new URL('../conferencia/painel.css',import.meta.url).href;
shadow.append(link);
const css=document.createElement('style');
css.textContent=`
#hmlModulos{display:grid;grid-template-columns:auto minmax(0,1fr);width:fit-content;max-width:100%;gap:4px;background:var(--lv-neutral);padding:4px;border-radius:13px;margin-top:12px;border:1px solid var(--lv-line)}
#hmlModulos button{min-height:44px;line-height:1.25;white-space:normal;font-size:14px;border:0;padding:6px 12px;min-width:0;color:var(--lv-ink)}
#hmlModulos [aria-pressed=true]{background:var(--lv-panel);box-shadow:0 1px 4px #173e641c;color:var(--lv-accent);outline:1px solid var(--lv-line)}
#conferencia {margin-top:16px}
body:has(#conferencia:not([hidden])) .mast :is(#syncNow,#profile){display:none}
body:has(#conferencia:not([hidden])) .mast .demo{font-size:0;gap:0}
body:has(#conferencia:not([hidden])) .mast .demo::after{content:"Homologação · Sem baixa";font-size:12px}
@media(max-width:820px){
 body:has(#conferencia:not([hidden])) .mast .wrap{grid-template-columns:minmax(0,1fr) 0 auto}
 #hmlModulos{width:100%;margin-top:8px}
 #hmlModulos:has(+ #workspace.view:not([hidden])){display:none}
 #hmlModulos button{font-size:13px;padding:4px 8px}
 #conferencia{margin-top:12px}
}`;
let panel;
const permitted=()=>parent!==window && parent===top && parent.location.origin===location.origin &&
  !!workspace.querySelector('#list') && !view.hidden;
async function renewToken(force) {
  if(!permitted()) return '';
  return typeof parent.__PORTAL_GET_TOKEN__==='function' ?
    parent.__PORTAL_GET_TOKEN__(force) : parent.__PORTAL_TOKEN__;
}
async function readStock(){
  // Somente após selecionar Saídas reais e revalidar o acesso a ambos os aplicativos.
  const send=async force=>{
    const token=await renewToken(force);
    if(!token) throw Error('Entre novamente pelo Portal.');
    return fetch('https://kvfjjtkwxxbvzlicwnrz.supabase.co/functions/v1/inventory-api/bootstrap',{
      method:'GET',headers:{Authorization:'Bearer '+token},credentials:'omit',redirect:'error',
      referrerPolicy:'no-referrer',cache:'no-store',signal:AbortSignal.timeout(30000)
    });
  };
  let result=await send(false);
  if(result.status===401)result=await send(true);
  if(!result.ok)throw Error('Não foi possível consultar o Estoque. Verifique sua sessão e atualize.');
  return result.json();
}
// Apenas os endpoints GET do serviço de homologação. A lista de solicitantes
// e as hipóteses ficam na memória desta tela, sem envio à API de reparos.
function reader() {
  let current=0;
  const service=connection({renewToken,permitted,revoke});
  async function usage(dates) {
    // "demo" é o seletor legado do GET /api/conferencia, sem leitura de estoque.
    const data=await service.load('demo',dates);
    if(data?.source!=='real' || !Array.isArray(data.rows) || data.rows.some(row=>
      !row?.personId || !row.productId || !row.unit || !Number.isFinite(row.used) || row.used<=0 ||
      !Array.isArray(row.uses) || !row.uses.length || row.uses.some(use=>!use?.id || !Number.isFinite(use.qty) || use.qty<=0))) {
      throw Error('Não foi possível confirmar a origem dos registros. Atualize o Portal.');
    }
    return data;
  }
  const item=row=>JSON.stringify([row.productId,row.unit]);
  async function load(mode,dates) {
    const request=++current;
    const valid=()=>current===request && permitted();
    if(mode==='usage')return usage(dates);
    if(mode!=='stock' || !valid() || !(await service.check())?.allowed || !valid())
      throw Error('Acesso ao controle de estoque indisponível.');
    const [data,uses]=await Promise.all([readStock(),usage(dates)]);
    if(!valid() || !data?.user?.administrator || ![data.recent,data.stock,data.requesters].every(Array.isArray))
      throw Error('Não foi possível validar as saídas do Estoque.');
    const report=compareEvents({...stockEvents(data),available:false},dates);
    const byProduct=new Map();
    for(const row of uses.rows) {
      const key=item(row);
      if(!byProduct.has(key))byProduct.set(key,[]);
      byProduct.get(key).push(row);
    }
    for(const row of report.rows) {
      row.returned=null;
      row.options=byProduct.get(item(row)) || [];
    }
    report.rows.sort((a,b)=>b.withdrawals.at(-1).at.localeCompare(a.withdrawals.at(-1).at));
    report.alerts.push(...(uses.alerts || []));
    return report;
  }
  return {load,cancel(){++current;}};
}
function toggle(stock) {
  title.textContent=stock?'Controle de Estoque':label;
  back.setAttribute('aria-pressed',String(!stock));
  open.setAttribute('aria-pressed',String(stock));
  view.hidden=!stock;
  workspace.hidden=stock;
  window.scrollTo(0,0);
}
function close() {
  panel?.destroy();
  panel=null;
  toggle(false);
}
function revoke() {
  close();
  nav.remove();
  view.remove();
  monitor.disconnect();
}
back.onclick=()=>{if(!view.hidden)close();};
open.onclick=()=>{
  if(!view.hidden || workspace.hidden)return;
  toggle(true);
  panel=mount(shadow,reader());
  shadow.querySelector('h2')?.focus({preventScroll:true});
};
document.addEventListener('visibilitychange',()=>{
  if(!document.hidden)panel?.refresh();
});
function install(){
  if(!workspace.querySelector('#list')) { revoke();return; }
  if(workspace.hidden || nav.isConnected)return;
  document.head.append(css);
  workspace.before(nav);
  workspace.after(view);
}
const monitor=new MutationObserver(install);
monitor.observe(workspace,{childList:true,attributes:true,attributeFilter:['hidden']});
install();
