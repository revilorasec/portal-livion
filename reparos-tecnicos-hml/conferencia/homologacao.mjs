// A mesma conferência da extensão do Estoque, isolada na área de testes do Portal.
// A sessão é do Portal, sem salvar token nem replicar movimentos na homologação.
import { connection } from './conexao.mjs';
import { mount } from './painel.mjs';

const workspace=document.getElementById('workspace');
const title=document.querySelector('.mast h1');
const label=title.textContent;
const nav=document.createElement('nav');
nav.id='hmlModulos';
nav.setAttribute('aria-label','Aplicativos em homologação');
nav.innerHTML='<button type="button" aria-controls="workspace" aria-pressed="true">Reparos</button><button type="button" aria-controls="conferencia" aria-pressed="false">Estoque · Conferência de componentes</button>';
const [back,open]=nav.children;
const sample=document.createElement('button');
sample.id='sampleOpen';
sample.type='button';
sample.textContent='Peças reais';
sample.setAttribute('aria-pressed','false');
sample.setAttribute('aria-controls','amostra');
open.before(sample);
const real=document.createElement('section');
real.id='amostra';
real.hidden=true;
real.setAttribute('aria-label','Amostra de peças da Claro');
const badges=document.querySelector('.mast .demo');
let badgeText;
let samplePanel, generation=0;
const view=document.createElement('section');
view.id='conferencia';
view.hidden=true;
view.setAttribute('aria-label','Controle de Estoque');
const shadow=view.attachShadow({mode:'open'});
const link=document.createElement('link');
link.rel='stylesheet';
link.href=new URL('./painel.css',import.meta.url).href;
shadow.append(link);
const css=document.createElement('style');
css.textContent=`
#hmlModulos{display:grid;grid-template-columns:auto auto minmax(0,1fr);width:fit-content;max-width:100%;gap:4px;background:var(--lv-neutral);padding:4px;border-radius:13px;margin-top:12px;border:1px solid var(--lv-line)}
#hmlModulos button{min-height:44px;line-height:1.25;white-space:normal;font-size:14px;border:0;padding:6px 12px;min-width:0;color:var(--lv-ink)}
#hmlModulos [aria-pressed=true]{background:var(--lv-panel);box-shadow:0 1px 4px #173e641c;color:var(--lv-accent);outline:1px solid var(--lv-line)}
#conferencia,#amostra {margin-top:16px}
body:has(#amostra:not([hidden])) .mast :is(#syncNow,#profile){display:none}
@media(max-width:520px){
 #hmlModulos button{overflow-wrap:anywhere}
 #hmlModulos [aria-controls=conferencia]{font-size:0!important;gap:0}
 #hmlModulos [aria-controls=conferencia]::before{content:"Conferência";font-size:13px}
}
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
function toggle(stock) {
  title.textContent=stock?'Controle de Estoque':label;
  back.setAttribute('aria-pressed',String(!stock));
  open.setAttribute('aria-pressed',String(stock));
  view.hidden=!stock;
  workspace.hidden=stock;
  window.scrollTo(0,0);
}
function close() {
  ++generation;
  samplePanel?.destroy();
  samplePanel=null;
  if(!real.hidden && badges)badges.replaceChildren(...badgeText);
  real.hidden=true;
  real.replaceChildren();
  sample.setAttribute('aria-pressed','false');
  panel?.destroy();
  panel=null;
  toggle(false);
}
function revoke() {
  close();
  nav.remove();
  real.remove();
  view.remove();
  monitor.disconnect();
}
back.onclick=()=>{if(!view.hidden || !real.hidden)close();};
sample.onclick=async ()=>{
  if(!real.hidden)return;
  close();
  const seq=generation;
  workspace.hidden=true;
  real.hidden=false;
  sample.setAttribute('aria-pressed','true');
  back.setAttribute('aria-pressed','false');
  if(badges){badgeText=[...badges.childNodes];badges.textContent='Amostra real · Somente leitura';}
  real.textContent='Abrindo amostra…';
  try {
    const {start}=await import('../amostra/iniciar.mjs');
    if(seq!==generation || real.hidden)return;
    real.replaceChildren();
    samplePanel=start(real,revoke);
  }catch{if(seq===generation)real.textContent='Amostra indisponível. Atualize o Portal.';}
};
open.onclick=()=>{
  if(!real.hidden)close();
  if(!view.hidden || workspace.hidden)return;
  toggle(true);
  const service=connection({renewToken,permitted,revoke,readStock});
  panel=mount(shadow,service);
  shadow.querySelector('h2')?.focus({preventScroll:true});
};
document.addEventListener('visibilitychange',()=>{
  if(!document.hidden && panel && !shadow.querySelector('.audit-card details[open] .audit-note'))panel.refresh();
});
function install(){
  if(!workspace.querySelector('#list')) { revoke();return; }
  if(workspace.hidden || nav.isConnected)return;
  document.head.append(css);
  workspace.before(nav);
  workspace.after(view,real);
}
const monitor=new MutationObserver(install);
monitor.observe(workspace,{childList:true,attributes:true,attributeFilter:['hidden']});
install();
