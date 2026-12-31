const escapeHTML = value => String(value ?? '').replace(/[&<>"']/g, c => ({
  '&':'&amp;', '<':'&lt;', '>':'&gt;', '"':'&quot;', "'":'&#39;'
})[c]);
const clean = value => String(value ?? '').normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase().trim();
const number = new Intl.NumberFormat('pt-BR',{maximumFractionDigits:6});
const fmt = value => Number.isFinite(value) ? number.format(value) : '—';
const time = new Intl.DateTimeFormat('pt-BR',{dateStyle:'short',timeStyle:'short',timeZone:'America/Sao_Paulo'});
function date(value) {
  if (!value) return '—';
  if (/^\d{4}-\d\d-\d\d$/.test(value)) return value.split('-').reverse().join('/');
  const d = new Date(value);
  return Number.isFinite(+d) ? time.format(d) : '—';
}
const states = {open:'Pendente', review:'Conferir', explained:'Justificado', ok:'Conferido', unknown:'Sem vínculo'};
const integerUnit = unit => /^(PC|PEÇA|UNIDADE|PACOTE)$/i.test(unit);
function difference(delta) {
  if (!Number.isFinite(delta)) return '—';
  if (!delta) return '0';
  const abs = Math.abs(delta);
  return `${fmt(abs)} ${delta > 0 ? 'retirado' : 'usado'}${abs > 1 ? 's' : ''} a mais`;
}
function formFor(row) {
  const max = Math.abs(row.pending);
  const reasons = row.pending > 0
    ? ['Devolução informada','Em posse do técnico','Danificado','Descartado','Outro destino']
    : ['Peça doadora','Retirada complementar','Outra origem'];
  return `<form class="audit-note">
    <h4>Registrar justificativa</h4>
    <p>Em aberto · ${fmt(max)} ${escapeHTML(row.unit)}. O registro fica na homologação e não movimenta o estoque.</p>
    <div class="audit-inputs">
      <label>${row.pending > 0 ? 'Destino' : 'Origem'}
        <select name="kind" required><option value="">Escolha uma opção</option>${reasons.map(x=>`<option>${x}</option>`).join('')}</select>
      </label>
      <label>Quantidade
        <input name="qty" required inputmode="${integerUnit(row.unit)?'numeric':'decimal'}" maxlength="22" autocomplete="off" value="${String(max).replace('.',',')}">
      </label>
    </div>
    <label>Referência
      <input name="reference" required maxlength="120" placeholder="${row.pending>0?'Documento, protocolo ou identificação':'Serial da doadora ou ID da retirada'}" autocomplete="off">
    </label>
    <label>Observação (opcional)<textarea name="text" rows="2" maxlength="500"></textarea></label>
    <div class="audit-error" role="alert" hidden></div>
    <button type="submit" class="audit-primary">Salvar justificativa</button>
  </form>`;
}
function evidence(title, records, fields, unit, empty) {
  return `<div class="audit-evidence"><h4>${title}</h4>${records?.length ? `<ul>${records.map(x=>{
    const [name,...info] = fields(x);
    return `<li><div><strong>${escapeHTML(name)}</strong>${info.filter(Boolean).map(v=>`<span>${escapeHTML(v)}</span>`).join('')}<time>${date(x.at)}</time></div>
      <b>${fmt(x.qty)} ${escapeHTML(unit)}</b></li>`;
  }).join('')}</ul>`:`<p>${empty}</p>`}</div>`;
}
function whatIf(row) {
  if(!row.tests?.length) return '<p>Para simular com estas quantidades, registre o mesmo componente em uma ficha de teste com técnico e quantidade.</p>';
  return `<div class="audit-simulation"><label>Simular com o uso de um técnico fictício
    <select class="audit-hypothesis"><option value="">Escolher registros de teste</option>
    ${row.tests.map((r,i)=>`<option value="${i}">${escapeHTML(r.person)} · ${fmt(r.used)} ${escapeHTML(r.unit)}</option>`).join('')}</select>
    </label><div class="audit-simulation-result" role="status"></div></div>`;
}
function details(row,demo) {
  return `<div class="audit-detail">
    <p class="audit-ids">ID do técnico · ${escapeHTML(row.personId || '—')} &nbsp; ID do produto · ${escapeHTML(row.productId || '—')}</p>
    <div class="audit-events">
      ${evidence('Saídas',row.withdrawals,x=>[x.id,x.purpose],row.unit,'Sem saídas neste período.')}
      ${row.returns?.length ? evidence('Devoluções',row.returns,x=>[x.id,x.purpose],row.unit,'') : ''}
      ${demo?evidence('Uso em reparos',row.uses,x=>[x.id,x.serial && 'Serial '+x.serial,x.type],row.unit,'Sem consumo identificado.') : ''}
    </div>
    ${demo && row.notes?.length ? evidence('Justificativas',row.notes,x=>[x.kind,x.previous?'Justificativa anterior. Não descontada do total atual.':'',x.reference,x.text],row.unit,'') : ''}
    ${!demo?whatIf(row):''}
    ${demo && row.state==='open' && Number.isFinite(row.pending) && row.pending!==0 ? formFor(row) : ''}
  </div>`;
}
function card(row,index) {
  const state = Object.hasOwn(states,row.state)?row.state:'review';
  const part = row.pn || row.productId || 'Sem código';
  return `<article class="audit-card" data-state="${state}" data-index="${index}">
    <div class="audit-top"><strong>${escapeHTML(row.person || 'Técnico não identificado')}</strong><span class="audit-badge">${states[state]}</span></div>
    <h3>${escapeHTML(part)}${row.description?' · '+escapeHTML(row.description):''}</h3>
    <p class="audit-unit">Unidade · ${escapeHTML(row.unit || '—')}</p>
    <dl class="audit-values">
      <div><dt>Saíram</dt><dd>${fmt(row.out)}</dd></div>
      <div><dt>Usados</dt><dd>${fmt(row.used)}</dd></div>
      <div><dt>Devolvidos</dt><dd>${fmt(row.returned)}</dd></div>
      <div class="${row.delta?'audit-diff':''}"><dt>Diferença</dt><dd>${difference(row.delta)}</dd></div>
    </dl>
    ${Number.isFinite(row.pending) && row.pending!==0 && row.pending!==row.delta?`<p>Falta justificar · ${difference(row.pending)}</p>`:''}
    <details><summary>${state==='open'?'Conferir e justificar':'Ver detalhes'}</summary></details>
  </article>`;
}
const layout = `
  <header class="audit-heading">
    <h2 tabindex="-1">Conferência de componentes</h2>
    <button type="button" id="auditRefresh">Atualizar</button>
  </header>
  <div class="audit-modes" role="group" aria-label="Origem da conferência">
    <button type="button" data-mode="demo" aria-pressed="true">Simulação</button>
    <button type="button" data-mode="stock" aria-pressed="false">Saídas reais</button>
  </div>
  <p class="audit-info"></p>
  <details class="audit-options"><summary>Filtrar por componente, técnico e período</summary>
  <div class="audit-filters">
    <label>Componente<input type="search" id="auditSearch" placeholder="PN, código ou descrição" autocomplete="off"></label>
    <label>Técnico<select id="auditPerson"><option value="">Todos</option></select></label>
    <label>Situação<select id="auditStatus">
      <option value="">Todas</option><option value="diff">Com diferença</option>
      <option value="open">Pendentes</option><option value="review">Conferir</option>
      <option value="explained">Justificados</option><option value="ok">Conferidos</option>
      <option value="unknown">Sem vínculo</option>
    </select></label>
  </div>
  <form class="audit-dates">
    <label>De<input id="auditFrom" type="date"></label><label>Até<input id="auditTo" type="date"></label>
    <button type="submit" id="auditApply">Aplicar período</button>
  </form>
  </details>
  <p class="audit-message" role="status" aria-live="polite"></p>
  <div class="audit-warning" role="alert" hidden></div>
  <div class="audit-kpi"></div>
  <div class="audit-rows"></div>
  <button type="button" id="auditMore" hidden>Mostrar mais</button>
`;

export function mount(root,{load,save}) {
  const panel = document.createElement('div');
  panel.className='audit';
  panel.innerHTML=layout;
  root.append(panel);
  const get=s=>panel.querySelector(s);
  get('.audit-options').open=matchMedia('(min-width:761px)').matches;
  const from=get('#auditFrom'), to=get('#auditTo'), person=get('#auditPerson'), status=get('#auditStatus'), search=get('#auditSearch');
  const list=get('.audit-rows'), metrics=get('.audit-kpi'), message=get('.audit-message'), warning=get('.audit-warning'), more=get('#auditMore');
  let rows=[],mode='demo',period={from:'',to:''},page=0,visible=[],generation=0,saving=false,dead=false,loaded=false;
  const filters=()=>Array.from(panel.querySelectorAll('.audit-filters select, .audit-filters input,.audit-dates input,.audit-dates button,#auditRefresh'));
  const lock=busy=>{
    panel.setAttribute('aria-busy',String(busy));
    filters().forEach(el=>el.disabled=busy);
    panel.querySelectorAll('[data-mode]').forEach(el=>el.disabled=saving);
    status.disabled=busy || mode==='stock';
  };
  function draw(append=false) {
    if (!loaded || dead) return;
    if(!append) {
      const words=clean(search.value).split(/\s+/);
      visible=rows.filter(row=>{
        if(person.value && String(row.personId||'')!==person.value) return false;
        if(status.value==='diff' ? !Number.isFinite(row.delta)||!row.delta : status.value && row.state!==status.value) return false;
        const text=clean([row.productId,row.pn,row.description,...row.uses.map(x=>x.serial),...row.uses.map(x=>x.id)].join(' '));
        return words.every(w=>text.includes(w));
      });
      const numbers=mode==='demo' ?
        [['Casos',visible.length],['Com diferença',visible.filter(r=>Number.isFinite(r.delta) && r.delta!==0).length],['Pendentes',visible.filter(r=>r.state==='open').length]] :
        [['Casos',visible.length],['Técnicos',new Set(visible.map(r=>r.personId).filter(Boolean)).size],['Produtos',new Set(visible.map(r=>r.productId).filter(Boolean)).size]];
      metrics.innerHTML=numbers.map(([name,n])=>`<div><b>${fmt(n)}</b><span>${name}</span></div>`).join('');
      list.replaceChildren();
      page=0;
    }
    if(!visible.length) list.innerHTML='<p>Nenhum registro para os filtros selecionados.</p>';
    const limit=Math.min(page+30,visible.length);
    for(let i=page;i<limit;i++) {
      const row=visible[i];
      list.insertAdjacentHTML('beforeend',card(row,i));
      const box=list.lastElementChild.querySelector('details');
      box.ontoggle=()=>{
        if(!box.open || box.querySelector('.audit-detail')) return;
        box.insertAdjacentHTML('beforeend',details(row,mode==='demo'));
        const choice=box.querySelector('.audit-hypothesis');
        if(choice)choice.onchange=()=>{
          const test=choice.value===''?null:row.tests[Number(choice.value)];
          const result=box.querySelector('.audit-simulation-result');
          result.innerHTML=test?`<p><b>Hipótese de teste</b> · Saíram ${fmt(row.out)} · Uso simulado ${fmt(test.used)} · ${difference((Math.round(row.out*1e6)-Math.round(test.used*1e6))/1e6)}</p>
            <p>Apenas para comparação. Nenhuma diferença será atribuída ao solicitante real.</p>
            ${evidence('Fichas fictícias',test.uses,x=>[x.id,x.serial && 'Serial '+x.serial,x.type],row.unit,'')}`:'';
        };
      };
    }
    page=limit;
    more.hidden=limit===visible.length;
  }
  async function refresh(success='') {
    if(saving || dead) return;
    const seq=++generation;
    loaded=false;
    lock(true);
    get('.audit-info').textContent=mode==='stock' ?
      'Saídas reais. O uso ficará disponível quando os reparos reais forem vinculados.' :
      'Homologação · dados fictícios. Uma diferença indica o que conferir.';
    message.textContent=success?'Justificativa registrada. Atualizando…':'Consultando registros…';
    list.replaceChildren();
    metrics.replaceChildren();
    warning.hidden=more.hidden=true;
    rows=[];visible=[];
    try {
      const data=await load(mode,{...period});
      if(seq!==generation || dead) return;
      if(!Array.isArray(data?.rows)) throw Error('Dados inválidos.');
      rows=data.rows;
      const people=new Map();
      for(const row of rows) if(row.personId) people.set(String(row.personId),row.person || row.personId);
      const last=person.value;
      person.replaceChildren(new Option('Todos',''));
      const names=new Set(),duplicates=new Set();
      for(const name of people.values()){if(names.has(name))duplicates.add(name);names.add(name);}
      for(const [id,name] of [...people].sort((a,b)=>String(a[1]).localeCompare(String(b[1]),'pt-BR'))) {
        person.add(new Option(duplicates.has(name)?name+' · '+id:name,id));
      }
      if(people.has(last))person.value=last;
      warning.textContent=(data.alerts||[]).join('\n');
      warning.hidden=!warning.textContent;
      const interval=period.from||period.to ? ' · '+(period.from?date(period.from):'Início')+' a '+(period.to?date(period.to):'hoje') : ' · Todo o período';
      message.textContent=(success?'Justificativa registrada. ':'')+'Atualizado em '+date(data.checkedAt)+interval;
      loaded=true;
      draw();
    } catch(e) {
      if(seq!==generation || dead) return;
      warning.hidden=false;
      warning.textContent=e.message || 'Não foi possível carregar a conferência.';
      message.textContent=success?'Registro salvo. Atualize para consultar.':'Tente novamente em Atualizar.';
    } finally {
      if(seq===generation && !dead) lock(false);
    }
  }
  panel.querySelectorAll('[data-mode]').forEach(btn=>btn.onclick=()=>{
    if(saving || mode===btn.dataset.mode) return;
    mode=btn.dataset.mode;
    panel.querySelectorAll('[data-mode]').forEach(other=>other.setAttribute('aria-pressed',String(other===btn)));
    search.value=person.value=status.value='';
    person.replaceChildren(new Option('Todos',''));
    warning.textContent='';
    from.value=period.from;
    to.value=period.to;
    to.setCustomValidity('');
    refresh();
  });
  get('#auditRefresh').onclick=()=>refresh();
  more.onclick=()=>draw(true);
  search.oninput=person.onchange=status.onchange=()=>draw();
  from.oninput=to.oninput=()=>to.setCustomValidity('');
  get('.audit-dates').onsubmit=e=>{
    e.preventDefault();
    if(from.value && to.value && from.value>to.value) {
      to.setCustomValidity('A data final deve ser igual ou posterior à inicial.');
      to.reportValidity();
      return;
    }
    period={from:from.value,to:to.value};
    refresh();
  };
  list.onsubmit=async event=>{
    event.preventDefault();
    const form=event.target;
    if(mode!=='demo'||!loaded||dead||saving||!form.matches('.audit-note')) return;
    const row=visible[Number(form.closest('.audit-card').dataset.index)];
    if(!row || row.state!=='open')return;
    const error=form.querySelector('.audit-error');
    const field=k=>form.elements.namedItem(k).value.trim();
    const kind=field('kind'),raw=field('qty'),qty=Number(raw.replace(',','.')),reference=field('reference'),text=field('text');
    error.hidden=false;
    if(!/^\d+(?:[.,]\d{1,6})?$/.test(raw)||!(qty>0 && qty<=Math.abs(row.pending))) {
      error.textContent='Informe uma quantidade maior que zero e até '+fmt(Math.abs(row.pending))+'.';
      form.elements.namedItem('qty').focus();return;
    }
    if(integerUnit(row.unit) && !Number.isInteger(qty)) {
      error.textContent='Informe uma quantidade inteira para esta unidade.';
      form.elements.namedItem('qty').focus();return;
    }
    if(!kind||!reference) {error.textContent='Escolha uma opção e informe a referência.';return;}
    error.hidden=true;
    saving=true;
    lock(true);
    list.inert=true;
    const submit=form.querySelector('button[type=submit]');
    submit.textContent='Salvando…';
    try {
      await save({key:row.key,stamp:row.stamp,kind,qty,reference,text});
    } catch(e) {
      if(!dead){
        error.hidden=false;
        error.textContent=e.message || 'Não foi possível confirmar. Atualize antes de repetir.';
        submit.textContent='Salvar justificativa';
        if(e.status===409 || e.status===401 || e.status===403)submit.disabled=true;
      }
      return;
    } finally {
      saving=false;
      list.inert=false;
      if(!dead)lock(false);
    }
    if(!dead)await refresh(true);
  };
  refresh();
  return {refresh:()=>refresh(),destroy(){dead=true;++generation;panel.remove();rows=[];visible=[];}};
}
