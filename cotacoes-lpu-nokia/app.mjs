import {api, hydrate, resetPhotos, retry, prepareImage} from './client.mjs?v=1';
import {views, brl, cents, dateLabel, resultLabel, related, urgency, key, groupBy, matches, byDate} from './domain.mjs?v=1';
const $ = id => document.getElementById(id);
const esc = text => String(text ?? '').replace(/[&<>"']/g, c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const icons = {
  all:'M4 4h16v16H4zM4 10h16M4 15h16M10 10v10',
  send:'M5 3h14v18H5zM9 8h6M9 12h6M9 16h3',
  maker:'M3 21V4h4v9l7-5v5l7-5v13zM8 17h1m4 0h1m4 0h1',
  result:'M12 3a9 9 0 1 0 .01 0M8 12l3 3 6-6',
  pn:'M3 5v14M7 5v14M10 5v14M15 5v14M18 5v14M21 5v14'
};
const tabs={all:'Todos',send:'Cotações',maker:'Fabricantes',result:'Resultados',pn:'PN'};
const icon = t => `<svg aria-hidden="true" viewBox="0 0 24 24"><path d="${icons[t]}"/></svg>`;
$('tabs').innerHTML=Object.entries(tabs).map(([t,label])=>`<button data-tab="${t}">${icon(t)}${label}</button>`).join('');
let rows=[],rights={},path=[],tab='all',limit=40,editing=null,dirty=false,saving=false,reading=0;
let photos={},accessLoaded=false,requestId,groups=[],page=0;
const num = r=>String(r.id).padStart(8,'0');
const tag = r=>`<span class="pill ${r.approved == null ? '' : r.approved?'won':'lost'}">${resultLabel(r)}</span>`;
const label = (i,name)=>tab==='send' && i===1 ? dateLabel(name) : name;
const moneyInput = n=> n==null?'':(n/100).toFixed(2).replace('.',',');
const sorters={
  new:byDate,near:(a,b)=>(a.due||'9999').localeCompare(b.due||'9999') || b.id-a.id,
  pn:(a,b)=>a.pn.localeCompare(b.pn,'pt-BR',{numeric:true}),
  css:(a,b)=>b.css.localeCompare(a.css,'pt-BR',{numeric:true}),
  price:(a,b)=>b.price-a.price
};
function notice(message,error=false) {
  $('notice').className=error?'warn':'';
  $('notice').innerHTML=esc(message)+(error?` <button data-reload>Tentar novamente</button>`:'');
}
async function load() {
  if ($('reload').disabled) return;
  $('reload').disabled=true;
  $('create').disabled=true;
  try {
    const data=await api('list');
    rows=data.rows;
    rights=data.rights;
    resetPhotos();
    $('workspace').hidden=false;
    $('create').hidden=!rights.edit;
    notice('');
    render();
  } catch (e) { notice(e.message,true); }
  finally { $('reload').disabled=false; $('create').disabled=false; }
}
function metrics() {
  const items=[
    ['Recebidos',rows.length,'all',''],
    ['Não cotados',rows.filter(r=>!r.sent).length,'send','Não cotados'],
    ['Ganhos',rows.filter(r=>r.approved===true).length,'result','Ganho'],
    ['Perdidos',rows.filter(r=>r.approved===false).length,'result','Perdido'],
    ['Sem resultado',rows.filter(r=>r.approved==null).length,'result','Sem resultado']
  ];
  $('stats').innerHTML=items.map(([name,count,t,g])=>`<button data-tab="${t}" data-group="${g}"><b>${count}</b>${name}</button>`).join('');
}
function thumb(id,view) {
  return `<button type="button" class="thumb" data-zoom aria-label="Ampliar ${view}"><img data-photo="${id}/${view}" alt="${view}"></button>`;
}
function card(r) {
  const warning=urgency(r);
  return `<tr data-id="${r.id}">
    <td><button class="link" data-open="${r.id}">${esc(r.pn)}</button><small>${esc(r.description)}</small></td>
    <td class="maker">${esc(r.maker)}</td>
    <td class="css">${esc(r.css || '—')}<small>#${num(r)}</small></td>
    <td class="deadline ${warning?'late':''}">${dateLabel(r.due)}<small>${warning|| (r.sent?'Enviado':'Não enviado')}</small></td>
    <td class="amount">${brl(r.price)}<small>TIM ${brl(r.tim)}</small></td>
    <td>${tag(r)}</td>
    <td class="thumbs">${r.photos.length?r.photos.map(v=>thumb(r.id,v)).join(''):''}</td></tr>`;
}
function render() {
  metrics();
  document.querySelectorAll('nav button').forEach(b=>b.setAttribute('aria-current',String(b.dataset.tab===tab)));
  let items=rows;
  for (const [i,name] of path.entries()) {
    items=groupBy(items,tab,i).find(g=>key(g.name)===key(name))?.items || [];
  }
  items=items.filter(r=>matches(r,$('search').value));
  const grouped=tab!=='all' && path.length<(tab==='send'?2:1);
  $('sortBox').hidden=grouped;
  $('trail').innerHTML=(path.length?`<button data-up>← Voltar</button> <strong>${path.map((n,i)=>esc(label(i,n))).join(' / ')}</strong>`:'')+
    `<span>${items.length} ${items.length===1?'item':'itens'}</span>`;
  let markup='';
  if (grouped) {
    groups=groupBy(items,tab,path.length);
    markup=groups.slice(0,limit).map(({name,items:list},index)=>{
      const deadline=tab==='send' && path.length ? urgency(list[0]) : '';
      const extra=tab==='pn' && list.length>1?'Histórico':deadline;
      return `<button class="group" data-index="${index}"><strong>${esc(label(path.length,name))}</strong>${extra?`<small class="${deadline?'late':''}">${extra}</small>`:''}<b>${list.length}</b> ›</button>`;
    }).join('');
  } else {
    items.sort(sorters[$('sort').value]);
    markup=`<table><thead><tr><th>Part Number / Descrição</th><th>Fabricante</th><th>CSS / ID</th><th>Prazo</th><th class="amount">Preço Nokia</th><th>Resultado</th><th>Fotos</th></tr></thead>
      <tbody>${items.slice(0,limit).map(card).join('')}</tbody></table>`;
  }
  $('results').innerHTML=items.length?markup:`<div class="empty">Nenhum item encontrado. <button data-clear>Ver todos</button></div>`;
  $('more').hidden=(grouped?groups:items).length<=limit;
  hydrate();
}

function state() { return {tab,path,limit,q:$('search').value,sort:$('sort').value,y:scrollY,page}; }
function go(t,next=[],clear=false) {
  history.replaceState(state(),'');
  tab=t; path=next; limit=40; page++;
  if (clear) $('search').value='';
  $('sort').value=tab==='send' && path[0]==='Não cotados'?'near':'new';
  scrollTo(0,0); history.pushState(state(),''); render();
}
function cancel() { return !saving && (!dirty || confirm('Descartar as alterações desta cotação?')); }
function clearSheet() {
  for (const p of Object.values(photos)) if (p.url) URL.revokeObjectURL(p.url);
  photos={}; $('fields').replaceChildren(); $('sheet').close(); editing=null; dirty=false;
}
history.replaceState(state(),'');
window.addEventListener('popstate',e=>{
  if ($('zoom').open) { $('zoom').close(); $('zoom').querySelector('img').removeAttribute('src'); return; }
  if ($('sheet').open) {
    if (!cancel()) { history.pushState({...state(),sheet:true},''); return; }
    clearSheet();
  }
  const s=e.state;
  if (!s || s.sheet || s.zoom) return;
  ({tab,path,limit,page}=s);
  $('search').value=s.q; $('sort').value=s.sort;
  if (!$('workspace').hidden) render();
  scrollTo(0,s.y);
});
window.addEventListener('beforeunload',e=>{if(dirty){e.preventDefault();e.returnValue='';}});
for (const id of ['zoom','sheet']) $(id).oncancel=e=>{e.preventDefault();history.back();};
$('search').oninput=()=>{limit=40; render();};
$('sort').onchange=render;
$('more').onclick=()=>{limit+=40;render();};
$('reload').onclick=load;
$('create').onclick=()=>openEditor();
$('back').onclick=$('closeZoom').onclick=()=>history.back();
document.addEventListener('click',e=>{
  const button=e.target.closest('button');
  if (button) {
    const d=button.dataset;
    if (d.tab) go(d.tab,d.group?[d.group]:[],d.group!==undefined);
    if (d.index!==undefined) go(tab,[...path,groups[Number(d.index)].name]);
    if (d.up!==undefined) {
      if (page) history.back();
      else go(tab,path.slice(0,-1));
    }
    if (d.clear!==undefined) go('all',[],true);
    if (d.reload!==undefined) load();
    if (d.zoom!==undefined) {
      const img=button.querySelector('img');
      if (!img.naturalWidth) { if (img.dataset.photo) retry(img); return; }
      const target=$('zoom').querySelector('img');
      target.src=img.src; target.alt=img.alt;
      history.pushState({...state(),zoom:true},''); $('zoom').showModal();
    }
    if (!d.open) return;
  }
  const tr=e.target.closest('tr[data-id]');
  if (tr) openEditor(rows.find(r=>r.id===Number(tr.dataset.id)));
});

function field(id,label,value,props='') {
  return `<label>${label}<input id="${id}" value="${esc(value)}" ${props} ${rights.edit?'':'readonly'}></label>`;
}
function openEditor(row=null, copy=null) {
  if (!copy) {
    history.replaceState(state(),'');
    history.pushState({...state(),sheet:true},'');
  } else clearSheet();
  const r=row||{};
  editing=row; requestId=crypto.randomUUID(); accessLoaded=false;
  $('title').textContent=row?'Cotação #'+num(row):'Nova cotação';
  $('message').textContent='';
  $('again').hidden=!rights.edit || !row;
  $('save').hidden=!rights.edit;
  $('fields').innerHTML=`
    <h3>Identificação</h3>
    <div class="grid">
      ${field('css','CSS · Nº da cotação Nokia',r.css,'maxlength="64" '+(!row||r.css?'required':'placeholder="Sem CSS no histórico"'))}
      ${field('due','Data limite',r.due,'type="date"')}
      ${field('pn','Part Number',r.pn||copy?.pn,'required maxlength="120" list="numbers"')}
      ${field('maker','Fabricante',r.maker||copy?.maker,'required maxlength="180" list="makers"')}
      <datalist id="makers">${options('maker')}</datalist><datalist id="numbers">${options('pn')}</datalist>
    </div>
    ${field('description','Descrição',r.description||copy?.description,'required maxlength="500"')}
    <div id="previous"></div>
    ${rights.access?`<div id="credentials"><button type="button" class="lpu-secondary" id="showAccess">${row?'Consultar':'Informar'} link e senha da Nokia</button></div>`:''}
    <h3>Fotos da peça</h3>
    <div class="grid gallery">${views.map(v=>`<section id="${v}"></section>`).join('')}</div>
    <h3>Precificação</h3>
    <div class="grid">
      ${field('tim','Valor TIM (R$)',moneyInput(r.tim??copy?.tim),'inputmode="decimal" placeholder="Valor praticado"')}
      ${field('discount','Diminuir do valor TIM (R$)',moneyInput(r.discount),'inputmode="decimal" placeholder="0,00"')}
    </div>
    <div class="total">Valor RH para Nokia <strong id="price"></strong></div>
    <div class="grid">
      <label>Enviado para Nokia?<select id="sent" ${rights.edit?'':'disabled'}><option value="no">Não</option><option value="yes">Sim</option></select></label>
      <label>Aprovado pela Nokia?<select id="approved"><option value="">Sem resultado</option><option value="yes">Sim · Ganho</option><option value="no">Não · Perdido</option></select></label>
    </div>
    <label>Observação<textarea id="notes" rows="3" maxlength="4000" ${rights.edit?'':'readonly'}>${esc(r.notes)}</textarea></label>`;
  $('sent').value=r.sent?'yes':'no';
  $('approved').value=r.approved==null?'':r.approved?'yes':'no';
  for (const v of views) {
    photos[v]=r.photos?.includes(v)?{mode:'keep',id:r.id}:{mode:'empty'};
    drawView(v);
  }
  if (rights.access) $('showAccess').onclick=showAccess;
  $('pn').oninput=historyList;
  $('tim').oninput=$('discount').oninput=price;
  $('sent').onchange=()=>{ if ($('sent').value==='no') $('approved').value=''; syncStatus(); };
  historyList(); price(); syncStatus();
  $('sheet').showModal(); $('fields').scrollTop=0;
  hydrate();
  if (copy) { dirty=true; $('css').focus(); }
}
function syncStatus() {
  const sent=$('sent').value==='yes';
  $('approved').disabled=!rights.edit || !sent;
  $('approved').options[0].textContent=sent?'Aguardando':'Sem resultado';
}
function options(k) {
  return [...new Set(rows.map(r=>r[k]))].sort().map(n=>`<option value="${esc(n)}"></option>`).join('');
}
function price() {
  const tim=cents($('tim').value),discount=cents($('discount').value)??0;
  $('tim').setCustomValidity(Number.isNaN(tim)?'Informe um valor válido em reais.':'');
  $('discount').setCustomValidity(Number.isNaN(discount)||discount>(tim??0)?'Informe um desconto de até o valor TIM.':'');
  $('price').textContent=$('tim').validationMessage || $('discount').validationMessage?'Confira os valores':brl((tim??0)-discount);
}
function historyList() {
  const pn=$('pn').value;
  for (const v of views) {
    const p=photos[v];
    if (p.mode==='reuse' && key(pn)!==key(p.pn)) { photos[v]={mode:'empty'}; drawView(v); }
  }
  const list=related(rows,pn,editing?.id);
  $('previous').innerHTML=list.length ? `<h3>Histórico deste PN (${list.length})</h3>
    ${list.map(r=>`<section><div><strong>CSS ${esc(r.css||'—')}</strong> · ${dateLabel(r.due)}<small>Nokia ${brl(r.price)} · TIM ${brl(r.tim)}</small></div>
      ${tag(r)}${rights.edit && !editing?`<button class="lpu-secondary" type="button" data-use="${r.id}">Usar dados</button>`:''}</section>`).join('')}`:'';
}
$('again').onclick=()=>{ if (cancel()) openEditor(null,editing); };
function drawView(v) {
  const p=photos[v];
  const preview=p.url?`<button class="thumb" type="button" data-zoom><img src="${p.url}" alt="${v}"></button>`:
    p.id?thumb(p.id,v):'<span class="blank">Sem foto</span>';
  $(v).innerHTML=`<b>${v}</b>${preview}${rights.edit?`<div class="pick">
    <button type="button" data-pick="camera">Câmera</button>
    <button type="button" data-pick="file">Anexar</button>
    <input type="file" accept="image/*" capture="environment" hidden>
    <input type="file" accept="image/*" hidden>
    ${p.mode!=='empty'?'<button type="button" class="remove" data-remove>Remover</button>':''}</div>`:''}`;
}
function setPhoto(view,p) {
  if (photos[view].url) URL.revokeObjectURL(photos[view].url);
  photos[view]=p; drawView(view); dirty=true; hydrate();
}
$('fields').addEventListener('click',e=>{
  const b=e.target.closest('button');
  if (!rights.edit || saving || !b) return;
  if (b.dataset.use) {
    const r=rows.find(x=>x.id===Number(b.dataset.use));
    $('maker').value=r.maker; $('description').value=r.description;
    $('tim').value=moneyInput(r.tim); price(); dirty=true;
    if (r.photos.length && confirm('Reaproveitar as fotos desta cotação nos campos livres?')) {
      for (const v of r.photos) if (photos[v].mode==='empty' || photos[v].mode==='reuse') setPhoto(v,{mode:'reuse',id:r.id,pn:r.pn});
      for (const v of views) if (photos[v].mode==='reuse' && photos[v].id!==r.id) setPhoto(v,{mode:'empty'});
    }
  }
  const container=b.closest('.gallery section');
  if (b.dataset.pick) container.querySelectorAll('input')[b.dataset.pick==='camera'?0:1].click();
  if (b.dataset.remove!==undefined) setPhoto(container.id,{mode:'empty'});
});
$('fields').addEventListener('change',async e=>{
  const el=e.target;
  if (el.type!=='file'||!el.files[0]) return;
  const view=el.closest('section').id;
  reading++; $('save').disabled=true; $('message').textContent='Preparando foto…';
  try {
    const file=await prepareImage(el.files[0]);
    if (el.isConnected) {
      setPhoto(view,{mode:'new',file,url:URL.createObjectURL(file)});
      $('message').textContent='';
    }
  } catch(err) { if (el.isConnected) $('message').textContent=err.message; }
  finally { reading--; $('save').disabled=!!reading||saving; el.value=''; }
});
async function showAccess() {
  const btn=$('showAccess');
  btn.disabled=true;
  try {
    const data=editing?await api('access',{id:editing.id}):{};
    if (!btn.isConnected) return;
    $('credentials').innerHTML=`${field('url','Link de acesso',data.url,'type="url" maxlength="2048"')}
      <div class="grid">${field('label','Texto do link',data.label,'maxlength="256"')}
      ${field('password','Senha',data.password,'type="password" autocomplete="new-password" maxlength="256"')}</div>
      <button type="button" id="unmask">Mostrar senha</button> <a id="visit" target="_blank" rel="noopener noreferrer" hidden>Abrir cotação ↗</a>`;
    accessLoaded=true;
    $('unmask').onclick=()=>{
      const reveal=$('password').type==='password';
      $('password').type=reveal?'text':'password';
      $('unmask').textContent=reveal?'Ocultar senha':'Mostrar senha';
    };
    $('url').oninput=()=>{
      const value=$('url').value.trim();
      const ok=/^https?:\/\//i.test(value) && URL.canParse(value);
      $('url').setCustomValidity(value && !ok?'Informe um link HTTP ou HTTPS.':'');
      $('visit').hidden=!ok; $('visit').href=ok?value:'';
    };
    $('url').oninput();
  } catch(e) { if (btn.isConnected) { btn.disabled=false; $('message').textContent=e.message; } }
}
$('editor').oninput=()=>{dirty=true;};
$('editor').onsubmit=async e=>{
  e.preventDefault();
  if (saving || reading || !rights.edit) return;
  const record={request:requestId,id:editing?.id,revision:editing?.revision,photos:{}};
  for (const f of ['css','pn','description','maker','notes']) record[f]=$(f).value.trim();
  record.due=$('due').value||null;
  record.tim=cents($('tim').value);
  record.discount=cents($('discount').value)??0;
  record.sent=$('sent').value==='yes';
  record.approved=$('approved').value===''?null:$('approved').value==='yes';
  if (accessLoaded) record.access_data={url:$('url').value,password:$('password').value,label:$('label').value};
  const form=new FormData();
  for (const [view,p] of Object.entries(photos)) {
    record.photos[view]=p.mode;
    if (p.mode==='reuse') record.reuse=p.id;
    if (p.file) form.append(view,p.file,view+'.jpg');
  }
  form.append('record',JSON.stringify(record));
  saving=true;
  $('fields').inert=true;
  $('save').disabled=$('again').disabled=$('back').disabled=true;
  $('message').textContent='Salvando cotação e fotos…';
  try {
    const updated=await api('save',form);
    rows=rows.filter(r=>r.id!==updated.id).concat(updated);
    resetPhotos();
    dirty=false;
    notice('Cotação #'+num(updated)+' salva.');
    history.back();
  } catch(err) { $('message').textContent=err.message; }
  finally {
    saving=false;
    $('fields').inert=false;
    $('save').disabled=$('again').disabled=$('back').disabled=false;
  }
};
load();
