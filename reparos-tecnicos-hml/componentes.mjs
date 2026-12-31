// Seletor exclusivo da ficha. O catálogo é consultado enquanto a janela estiver aberta.
const el = id => document.getElementById(id);
const normalize = value => String(value ?? '').normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase().trim();
const fractional = unit => /^(LITRO|QUILOGRAMA|L|KG|METRO|M)$/i.test(unit);
const label = p => [p.pn || p.code || p.id,p.description].filter(Boolean).join(' · ');
const quantityOk = p => (fractional(p.unit) ? /^\d{1,9}(?:[,.]\d{1,3})?$/ : /^\d{1,9}$/).test(p.quantity)
  && Number(p.quantity.replace(',','.')) > 0;
export function componentSummary(fields) {
  return [fields.components,...(fields.componentItems || []).map(p => label(p)+' × '+p.quantity+' '+p.unit)]
    .filter(Boolean).join('\n');
}
export function componentPicker({api,safe,revoke}) {
  const modal=el('componentDialog'), search=el('componentQuery'), list=el('componentResults'),
    count=el('componentCount'), refresh=el('reloadComponents');
  let field,products=[],stamp='',pageSize=40,generation=0,timer,debounce,loading=false;
  const items=()=>field?.draft.componentItems || [];
  function close() {
    ++generation;
    clearInterval(timer);
    clearTimeout(debounce);
    loading=false;
    if(modal.open) modal.close();
    list.replaceChildren();
    products=[];
    stamp='';
  }
  function change(next) {
    if(!next.length && !field.previouslySaved) delete field.draft.componentItems;
    else field.draft.componentItems=next;
    field.update();
  }
  function renderChosen() {
    const target=el('chosenComponents');
    target.innerHTML=items().map(p=>`<div class="pickedPart">
      <div class="partInfo"><b>${safe(p.pn||p.code||p.id)}</b><span>${safe(p.description)}</span>
      ${p.code?'<small>Cód. '+safe(p.code)+'</small>':''}</div>
      <label><span>Qtd. · ${safe(p.unit)}</span>
        <input inputmode="${fractional(p.unit)?'decimal':'numeric'}" enterkeyhint="done" maxlength="13"
          data-quantity="${safe(p.id)}" aria-label="Quantidade de ${safe(label(p))}"
          value="${safe(p.quantity)}" ${field.edit?'':'readonly'}></label>
      ${field.edit?`<button type="button" data-remove-product="${safe(p.id)}" aria-label="Remover ${safe(label(p))}">×</button>`:''}
    </div>`).join('');
    target.querySelectorAll('[data-quantity]').forEach((input,i)=>{
      const item=items()[i];
      const validate=()=>input.setAttribute('aria-invalid',String(!quantityOk(item)));
      validate();
      input.oninput=e=>{
        e.stopPropagation();
        item.quantity=input.value.trim();
        validate();
        field.update();
      };
      input.onkeydown=e=>{ if(e.key==='Enter'){e.preventDefault(); input.blur();} };
    });
    target.querySelectorAll('[data-remove-product]').forEach(btn=>btn.onclick=()=>{
      change(items().filter(p=>p.id!==btn.dataset.removeProduct));
      renderChosen();
      el('findComponent').focus({preventScroll:true});
    });
  }
  function render(reset=false) {
    const query=normalize(search.value);
    const words=query.split(/\s+/);
    const hits=query?products.filter(p=>words.every(w=>p.search.includes(w))):products;
    const chosen=new Set(items().map(p=>p.id));
    const scroll=reset?0:list.scrollTop;
    count.textContent=hits.length?hits.length+' de '+products.length+' itens do Estoque':
      products.length?'Nenhum componente encontrado.':'Nenhum item ativo no Estoque.';
    list.innerHTML=hits.slice(0,pageSize).map(p=>`<button type="button" data-product-id="${safe(p.id)}">
      <span class="partInfo"><b>${safe(p.pn||p.code||p.id)}</b><span>${safe(p.description)}</span>
      <small>${safe([p.code && 'Cód. '+p.code,p.unit,p.type].filter(Boolean).join(' · '))}</small></span>
      <span>${chosen.has(p.id)?'Editar qtd.':'+'}</span></button>`).join('')+
      (pageSize<hits.length?'<button type="button" id="moreComponents">Mostrar mais</button>':'');
    list.scrollTop=scroll;
  }
  list.onclick=e=>{
    const button=e.target.closest('button');
    if(!button || !modal.open || !field?.edit || !field.ready()) return;
    if(button.id==='moreComponents'){ pageSize+=40; render(); return; }
    const p=products.find(row=>row.id===button.dataset.productId);
    if(!p) return;
    if(!items().some(item=>item.id===p.id)){
      const {id,pn,description,code,unit}=p;
      change([...items(),{id,pn,description,code,unit,quantity:'1'}]);
    }
    close();
    renderChosen();
    const input=Array.from(el('chosenComponents').querySelectorAll('input')).find(i=>i.dataset.quantity===p.id);
    input.focus();
    input.select();
    input.scrollIntoView({block:'nearest'});
  };
  async function sync() {
    if(!modal.open || document.hidden || loading) return;
    loading=true;
    const run=generation;
    refresh.disabled=true;
    if(!stamp) count.textContent='Consultando o Estoque…';
    try {
      const data=await api('/components'+(stamp?'?since='+encodeURIComponent(stamp):''));
      if(!modal.open || generation!==run) return;
      if(!data.unchanged) {
        products=data.products.map(p=>({...p,search:normalize([p.pn,p.description,p.code,p.barcode,p.type,p.id].join(' '))}))
          .sort((a,b)=>a.description.localeCompare(b.description,'pt-BR',{numeric:true}) || a.pn.localeCompare(b.pn));
        stamp=data.stamp;
        render();
      }
    } catch(error) {
      if(run!==generation) return;
      if([401,403].includes(error.status)){close();revoke();return;}
      products=[]; stamp=''; list.replaceChildren();
      count.textContent='Catálogo indisponível. Toque em Atualizar.';
    } finally {
      if(run===generation) {loading=false;refresh.disabled=false;}
    }
  }
  search.oninput=()=>{
    pageSize=40;
    if(stamp) render(true);
    clearTimeout(debounce);
    debounce=setTimeout(sync,350);
  };
  refresh.onclick=sync;
  modal.onclose=()=>{ if(!modal.open) close(); };
  document.addEventListener('visibilitychange',sync);
  window.addEventListener('focus',sync);
  window.addEventListener('online',sync);
  return {
    close,
    clear(){close();field=null;},
    mount(draft,edit,update,ready){
      close();
      field={draft,edit,update,ready,previouslySaved:Array.isArray(draft.componentItems)};
      el('componentBox').innerHTML=`<div class="partHead">Componentes trocados</div>
        ${draft.components?'<div class="partLegacy">Registro anterior · '+safe(draft.components)+'</div>':''}
        <div id="chosenComponents"></div>
        ${edit?'<button type="button" id="findComponent" class="action" aria-haspopup="dialog">+ Adicionar componente</button><small>Somente registro do reparo. Sem baixa no estoque.</small>':''}`;
      renderChosen();
      if(edit) el('findComponent').onclick=()=>{
        if(!field.ready()) return;
        search.value=''; pageSize=40;
        modal.showModal();
        search.focus();
        sync();
        timer=setInterval(sync,5000);
      };
    },
    invalid(){return el('chosenComponents')?.querySelector('[aria-invalid=true]');}
  };
}
