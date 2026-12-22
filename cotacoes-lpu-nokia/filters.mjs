import {views, cents, dateLabel, key, searchKey, choiceLabel, outcomes} from './domain.mjs?v=3';

const $ = id=>document.getElementById(id);
const names={maker:'Fabricante',pn:'Part Number',css:'CSS',due:'Data limite',description:'Descrição',notes:'Observação',
  id:'ID',from:'De',to:'Até',sent:'Envio',photo:'Fotos',deadline:'Prazo',result:'Resultado'};
const amounts={price:'Preço Nokia',tim:'Valor TIM',discount:'Desconto'};
const boxes=[...document.querySelectorAll('#filters .choices')];
let selected={},onChange;
const inputs=()=>[...$('filters').querySelectorAll('[name]')];

export function readFilters() {
  const values={search:$('search').value,selected,repeated:$('repeated').checked};
  for (const field of inputs()) if (field.value) values[field.name]=field.value;
  return values;
}

function collapse(box) {
  box.querySelector('.options').hidden=true;
  box.querySelector('button').setAttribute('aria-expanded','false');
}
function narrow(box) {
  const query=searchKey(box.querySelector('input').value);
  let found=0;
  for (const label of box.querySelectorAll('.options label')) {
    label.hidden=!searchKey(label.textContent).includes(query);
    if (!label.hidden) found++;
  }
  box.querySelector('small').hidden=!!found;
}
function expand(box) {
  narrow(box);
  const list=box.querySelector('.options');
  list.hidden=false;
  box.querySelector('button').setAttribute('aria-expanded','true');
}

export function refreshChoices(rows) {
  for (const box of boxes) {
    const k=box.dataset.field, list=box.querySelector('.options');
    const options=new Map();
    for (const row of rows) {
      const label=choiceLabel(row,k);
      options.set(key(label),label);
    }
    const sorted=[...options.values()].sort((a,b)=>{
      if (k!=='due') return a.localeCompare(b,'pt-BR',{numeric:true});
      const iso=d=>d==='Sem prazo'?'':d.split('/').reverse().join('');
      return iso(b).localeCompare(iso(a));
    });
    list.replaceChildren();
    for (const name of sorted) {
      const label=document.createElement('label'), input=document.createElement('input');
      input.type='checkbox'; input.value=name; input.dataset.choice=k;
      label.append(input, name);
      list.append(label);
    }
    const empty=document.createElement('small');
    empty.textContent='Nenhuma opção';
    list.append(empty);
    collapse(box);
  }
  syncChecks();
}

function syncChecks() {
  for (const input of $('filters').querySelectorAll('[data-choice]')) {
    input.checked=!!selected[input.dataset.choice]?.some(v=>key(v)===key(input.value));
  }
}

function showPanel(open) {
  $('filters').hidden=!open;
  $('toggleFilters').setAttribute('aria-expanded',String(open));
  boxes.forEach(collapse);
  const clear=$('activeFilters').querySelector('[data-clear]');
  if (clear) clear.hidden=open;
}
export function restoreFilters(values={},open=false) {
  selected=values.selected||{};
  $('repeated').checked=!!values.repeated;
  $('search').value=values.search||'';
  for (const field of inputs()) field.value=values[field.name]||'';
  showPanel(open);
  syncChecks();
}

export function initFilters(change) {
  onChange=change;
  $('outcomes').innerHTML=Object.entries(outcomes).map(([name,tone])=>
    `<label class="pill ${tone}"><input type="checkbox" data-choice="result" value="${name}">${name}</label>`).join('');
  for (const view of views) $('filters').querySelector('[name=photo]').add(new Option('Com '+view,view));
  $('amounts').innerHTML=Object.entries(amounts).map(([k,name])=>{
    names[k+'Min']=name+' mín.';
    names[k+'Max']=name+' máx.';
    return `<div>${name} (R$)<div class="range">
      <input name="${k}Min" aria-label="${name} mínimo" inputmode="decimal" placeholder="Mínimo">
      <input name="${k}Max" aria-label="${name} máximo" inputmode="decimal" placeholder="Máximo"></div></div>`;
  }).join('');
  for (const box of boxes) {
    const k=box.dataset.field;
    box.innerHTML=`<label for="query-${k}">${names[k]}</label>
      <div class="combo"><input id="query-${k}" type="search" name="${k}" autocomplete="off" placeholder="Digitar ou marcar">
      <button aria-label="Opções de ${names[k]}" aria-controls="options-${k}" aria-expanded="false">⌄</button></div>
      <div class="options" id="options-${k}" hidden></div>`;
    const input=box.querySelector('input'), toggle=box.querySelector('button');
    input.oninput=input.onclick=()=>expand(box);
    toggle.onclick=()=>toggle.getAttribute('aria-expanded')==='true'?collapse(box):expand(box);
    box.onkeydown=e=>{
      if (e.key==='Escape' || e.key==='Enter' && e.target===input) { collapse(box); input.focus(); }
      if (e.key==='ArrowDown' && e.target===input) {
        e.preventDefault(); expand(box); box.querySelector('label:not([hidden]) input')?.focus();
      }
    };
  }
  function closeOthers(e) {
    for (const box of boxes) if (!box.contains(e.target)) collapse(box);
  }
  document.addEventListener('pointerdown',closeOthers);
  document.addEventListener('focusin',closeOthers);
  $('sentOnly').onchange=()=>{
    $('filters').querySelector('[name=sent]').value=$('sentOnly').checked?'yes':'';
    change();
  };
  $('repeated').onchange=change;
  $('filters').oninput=e=>{
    const el=e.target, k=el.dataset.choice;
    if (k) {
      const rest=(selected[k]||[]).filter(v=>key(v)!==key(el.value));
      selected={...selected,[k]:el.checked?[...rest,el.value]:rest};
      const box=el.closest('.choices');
      if (box) { box.querySelector('input').value=''; narrow(box); }
    }
    change();
  };
  $('toggleFilters').onclick=()=>showPanel($('filters').hidden);
  $('showMatches').onclick=()=>{
    showPanel(false);
    $('toggleFilters').focus({preventScroll:true});
    $('toggleFilters').scrollIntoView({block:'nearest'});
  };
  $('search').oninput=change;
}

export function showActive(values,count) {
  const area=$('activeFilters');
  $('sentOnly').checked=values.sent==='yes';
  area.replaceChildren();
  let total=0;
  function chip(label,remove) {
    total++;
    const button=document.createElement('button');
    button.textContent=label+' ×';
    button.setAttribute('aria-label','Remover '+label);
    button.onclick=()=>{ remove(); onChange(); };
    area.append(button);
  }
  if (values.repeated) chip('PNs repetidos',()=>{ $('repeated').checked=false; });
  for (const field of inputs()) {
    const name=field.name;
    if (field.inputMode==='decimal') field.setAttribute('aria-invalid',String(Number.isNaN(cents(field.value))));
    if (!values[name]) continue;
    const label=field.selectedOptions?.[0]?.textContent || (field.type==='date'?dateLabel(field.value):field.value);
    chip(names[name]+' · '+label,()=>{field.value='';});
  }
  for (const [k,items] of Object.entries(selected)) for (const item of items) {
    chip(item,()=>{selected={...selected,[k]:items.filter(v=>v!==item)}; syncChecks();});
  }
  if (total || values.search) {
    const clear=document.createElement('button');
    clear.textContent='Limpar filtros'; clear.dataset.clear='';
    clear.hidden=!$('filters').hidden;
    area.append(clear);
  }
  $('toggleFilters').lastChild.textContent=total?'Filtros ('+total+')':'Filtros';
  $('showMatches').textContent='Ver '+count+(count===1?' item':' itens');
  return total>0 || !!values.search;
}
