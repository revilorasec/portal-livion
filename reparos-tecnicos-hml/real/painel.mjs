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
function evidence(row,stock) {
  const events=stock?row.withdrawals:row.uses;
  const records=events.map(event=>{
    const fields=stock?[event.purpose]:[
      event.invoice && 'Nota ou documento '+event.invoice,
      event.serial && 'Serial '+event.serial,event.type
    ];
    return `<li><div><strong>ID ${escapeHTML(event.id)}</strong>
      ${fields.filter(Boolean).map(v=>`<span>${escapeHTML(v)}</span>`).join('')}
      <time>${date(event.at)}</time></div><b>${fmt(event.qty)} ${escapeHTML(row.unit)}</b></li>`;
  });
  return `<div class="audit-detail"><p class="audit-ids">ID ${stock?'do solicitante':'do técnico'} · ${escapeHTML(row.personId)}<br>
    ID do produto · ${escapeHTML(row.productId)}</p>
    <div class="audit-evidence"><h4>${stock?'Saídas do Estoque':'Uso na homologação'}</h4><ul>${records.join('')}</ul></div>
    ${stock && row.options?.length?hypothesis(row.options):''}</div>`;
}
function hypothesis(options) {
  return `<div class="audit-simulation">
    <p>Hipótese para o mesmo produto e unidade. Escolha um grupo de reparos para comparar quantidades. O cálculo não comprova o destino da retirada.</p>
    <label>Uso na homologação<select class="audit-hypothesis"><option value="">Escolha os registros</option>
      ${options.map((r,i)=>`<option value="${i}">${fmt(r.used)} ${escapeHTML(r.unit)} · ID ${escapeHTML(r.uses.map(x=>x.id).join(', '))}</option>`).join('')}
    </select></label>
    <div class="audit-simulation-result" role="status"></div>
  </div>`;
}
function card(row,stock) {
  const count=stock?row.withdrawals.length:row.uses.length;
  const part=row.pn || row.productId;
  return `<article class="audit-card">
    <div class="audit-top"><strong>${escapeHTML(row.person || row.personId)}</strong>
      <span class="audit-badge">${fmt(stock?row.out:row.used)} ${escapeHTML(row.unit)}</span></div>
    <h3>${escapeHTML(part)}${row.description?' · '+escapeHTML(row.description):''}</h3>
    <p class="audit-unit">${stock?'Saídas do solicitante':'Uso na homologação'} · ${count===1?'1 registro':fmt(count)+' registros'}</p>
    <details><summary>${stock?'Ver saídas':'Ver peças e notas'}</summary></details>
  </article>`;
}
const layout = `
  <header class="audit-heading">
    <h2 tabindex="-1">Conferência de componentes</h2>
    <button type="button" id="auditRefresh">Atualizar</button>
  </header>
  <div class="audit-modes" role="group" aria-label="Origem da conferência">
    <button type="button" data-mode="usage" aria-pressed="true">Uso na homologação</button>
    <button type="button" data-mode="stock" aria-pressed="false">Saídas reais</button>
  </div>
  <p class="audit-info"></p>
  <details class="audit-options"><summary>Filtrar por componente, pessoa e período</summary>
  <div class="audit-filters">
    <label>Buscar<input type="search" id="auditSearch" placeholder="Componente, ID, serial ou nota" autocomplete="off"></label>
    <label><span id="auditRole">Técnico</span><select id="auditPerson"><option value="">Todos</option></select></label>
    <label>Unidade<select id="auditUnit"><option value="">Todas</option></select></label>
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

export function mount(root,{load,cancel}) {
  const panel=document.createElement('div');
  panel.className='audit';
  panel.innerHTML=layout;
  root.append(panel);
  const get=s=>panel.querySelector(s);
  get('.audit-options').open=matchMedia('(min-width:761px)').matches;
  const from=get('#auditFrom'),to=get('#auditTo'),person=get('#auditPerson'),unit=get('#auditUnit'),search=get('#auditSearch');
  const list=get('.audit-rows'),metrics=get('.audit-kpi'),message=get('.audit-message'),warning=get('.audit-warning'),more=get('#auditMore');
  const modes=panel.querySelectorAll('[data-mode]');
  const filters=panel.querySelectorAll('.audit-options input,.audit-options select,.audit-options button,#auditRefresh');
  let rows=[],mode='usage',period={from:'',to:''},visible=[],generation=0,dead=false,loaded=false;

  function draw(append=false) {
    if(!loaded || dead)return;
    const stock=mode==='stock';
    if(!append) {
      const words=clean(search.value).split(/\s+/).filter(Boolean);
      visible=rows.filter(row=>{
        if(person.value && String(row.personId)!==person.value)return false;
        if(unit.value && row.unit!==unit.value)return false;
        if(!words.length)return true;
        const events=stock?row.withdrawals:row.uses;
        const text=clean([row.productId,row.pn,row.description,row.personId,row.person,
          ...events.flatMap(x=>[x.id,x.serial,x.invoice,x.type,x.purpose])].join(' '));
        return words.every(w=>text.includes(w));
      });
      const counts=[
        ['Grupos',visible.length],
        [stock?'Solicitantes':'Técnicos',new Set(visible.map(r=>r.personId)).size],
        ['Produtos',new Set(visible.map(r=>r.productId)).size]
      ];
      metrics.innerHTML=counts.map(([name,n])=>`<div><b>${fmt(n)}</b><span>${name}</span></div>`).join('');
      list.replaceChildren();
    }
    if(!visible.length) {
      list.textContent=rows.length?'Nenhum grupo corresponde aos filtros.':stock?
        'Nenhum registro de saída confirmado neste período.':
        'Ainda não há componentes registrados nas cópias de reparos neste período.';
    }
    const start=list.childElementCount,limit=Math.min(start+30,visible.length);
    for(let i=start;i<limit;i++) {
      const row=visible[i];
      list.insertAdjacentHTML('beforeend',card(row,stock));
      const box=list.lastElementChild.querySelector('details');
      box.ontoggle=()=>{
        if(!box.open || box.querySelector('.audit-detail'))return;
        box.insertAdjacentHTML('beforeend',evidence(row,stock));
        const choice=box.querySelector('.audit-hypothesis');
        if(choice)choice.onchange=()=>{
          const result=box.querySelector('.audit-simulation-result');
          const entry=choice.value===''?null:row.options[Number(choice.value)];
          if(!entry){result.textContent='';return;}
          const diff=(Math.round(row.out*1e6)-Math.round(entry.used*1e6))/1e6;
          result.textContent=`Hipótese · Saídas ${fmt(row.out)} · Uso selecionado ${fmt(entry.used)} · Saídas menos uso ${fmt(diff)} ${row.unit}. Sem vínculo confirmado entre pessoas ou movimentos.`;
        };
      };
    }
    more.hidden=limit===visible.length;
  }
  function options(lastPerson,lastUnit) {
    const people=new Map(rows.map(r=>[String(r.personId),r.person || r.personId]));
    const names=new Set(),duplicates=new Set();
    for(const name of people.values()){if(names.has(name))duplicates.add(name);names.add(name);}
    for(const [id,name] of [...people].sort((a,b)=>String(a[1]).localeCompare(String(b[1]),'pt-BR'))) {
      person.add(new Option(duplicates.has(name)?name+' · '+id:name,id));
    }
    const units=new Set(rows.map(r=>r.unit));
    for(const u of [...units].sort())unit.add(new Option(u,u));
    if(people.has(lastPerson))person.value=lastPerson;
    if(units.has(lastUnit))unit.value=lastUnit;
  }
  async function refresh() {
    if(dead)return;
    const seq=++generation,stock=mode==='stock';
    const lastPerson=person.value,lastUnit=unit.value;
    loaded=false;
    panel.setAttribute('aria-busy','true');
    filters.forEach(el=>el.disabled=true);
    get('.audit-info').textContent=stock?
      'Consulta ao Estoque por solicitante. Não há vínculo automático com reparos nem confirmação de devoluções. Estornos são excluídos.':
      'Quantidades nas cópias de reparos alteradas na homologação, agrupadas por técnico, produto e unidade. O registro não dá baixa no Estoque.';
    get('#auditRole').textContent=stock?'Solicitante':'Técnico';
    search.placeholder=stock?'Componente, ID ou finalidade':'Componente, ID, serial ou nota';
    message.textContent='Consultando registros…';
    list.replaceChildren();
    metrics.replaceChildren();
    person.replaceChildren(new Option('Todos',''));
    unit.replaceChildren(new Option('Todas',''));
    warning.textContent='';
    warning.hidden=more.hidden=true;
    rows=[];visible=[];
    try {
      const data=await load(mode,{...period});
      if(seq!==generation || dead)return;
      rows=data.rows;
      options(lastPerson,lastUnit);
      warning.textContent=(data.alerts||[]).join('\n');
      warning.hidden=!warning.textContent;
      const interval=period.from||period.to?' · '+(period.from?date(period.from):'Início')+' a '+(period.to?date(period.to):'hoje'):' · Todo o período';
      message.textContent='Atualizado em '+date(data.checkedAt)+interval;
      loaded=true;
      draw();
    } catch(e) {
      if(seq!==generation || dead)return;
      warning.hidden=false;
      warning.textContent=e.message || 'Não foi possível carregar a conferência.';
      message.textContent='Tente novamente em Atualizar.';
    } finally {
      if(seq===generation && !dead) {
        panel.setAttribute('aria-busy','false');
        filters.forEach(el=>el.disabled=false);
      }
    }
  }
  modes.forEach(btn=>btn.onclick=()=>{
    if(mode===btn.dataset.mode)return;
    mode=btn.dataset.mode;
    modes.forEach(other=>other.setAttribute('aria-pressed',String(other===btn)));
    search.value=person.value=unit.value='';
    from.value=period.from;
    to.value=period.to;
    to.setCustomValidity('');
    refresh();
  });
  get('#auditRefresh').onclick=()=>refresh();
  more.onclick=()=>draw(true);
  search.oninput=person.onchange=unit.onchange=()=>draw();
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
  refresh();
  return {refresh,destroy(){dead=true;++generation;cancel?.();panel.remove();rows=[];visible=[];}};
}
