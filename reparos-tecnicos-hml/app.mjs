import { componentPicker, componentSummary } from './componentes.mjs?v=normal4';
import { api, clearPhotos, inPortal, loadPhotos } from './portal.mjs?v=normal4';
import { binding, exactPair, filterUnits, locate, repairKeys, testKeys, validReading } from './domain.mjs?v=normal4';
import { setupMedia } from './media.mjs?v=normal4';

const $ = id => document.getElementById(id);
const safe = s => String(s ?? '').replace(/[&<>"']/g, c => ({"&":"&amp;","<":"&lt;",">":"&gt;","\"":"&quot;","'":"&#39;"}[c]));
const icons = {
  search: 'M20.5 20.5l-5-5M17.5 10a7.5 7.5 0 1 1-15 0 7.5 7.5 0 0 1 15 0',
  qr: 'M3 3h7v7H3zM14 3h7v7h-7zM3 14h7v7H3zM14 14h2v2h-2zM20 14v3h-1M14 20h3M20 20h1v1',
  flask: 'M9 3h6M10 3v6L4 19q-1 2 2 2h12q3 0 2-2L14 9V3M7 14h10',
  check: 'M4 12l5 5L20 6',
  back: 'M20 12H4m7-7-7 7 7 7',
  x: 'M6 6l12 12M18 6 6 18',
  alert: 'M12 9v4m0 3v.3M10 4 2 18q-1 2 2 2h16q3 0 2-2L14 4q-2-3-4 0',
  user: 'M16 7a4 4 0 1 1-8 0 4 4 0 0 1 8 0M4 21a8 7 0 0 1 16 0',
  camera: 'M3 6h4l2-3h6l2 3h4q1 0 1 2v10q0 2-2 2H4q-2 0-2-2V8q0-2 1-2M16 13a4 4 0 1 1-8 0 4 4 0 0 1 8 0',
  image: 'M3 3h18v18H3zM3 17l6-6 4 4 3-3 5 5M15 7h1v1h-1z',
  lock: 'M5 10h14v11H5zM8 10V7a4 4 0 0 1 8 0v3M12 14v3',
  repair: 'M21 7a6 6 0 0 1-8 7l-7 7-3-3 7-7a6 6 0 0 1 7-8l-4 4 4 4z',
  tests: 'M2 12h5l3-8 4 16 3-8h5',
  history: 'M3 11a9 9 0 1 1 2 7M3 5v6h6M12 7v6l3 2',
  chip: 'M5 5h14v14H5zM9 9h6v6H9zM9 2v3m6-3v3M9 19v3m6-3v3M2 9h3m-3 6h3m14-6h3m-3 6h3'
};
const icon = name => `<svg viewBox="0 0 24 24" aria-hidden="true"><path d="${icons[name]}"/></svg>`;
document.querySelectorAll('[data-icon]').forEach(el => el.outerHTML = icon(el.dataset.icon));
document.querySelectorAll('[data-close]').forEach(el => el.onclick = () => el.closest('dialog').close());
const options = (items, current) => items.map(s => `<option${s === current ? ' selected' : ''}>${safe(s)}</option>`).join('');
const date = iso => new Date(iso).toLocaleString('pt-BR', {dateStyle:'short', timeStyle:'short'});
const small = matchMedia('(max-width: 820px)');
// O teclado de alguns celulares reduz só a área visual e mantém o layout original.
function adjustViewport() {
  const viewport = window.visualViewport;
  const typing = small.matches && document.activeElement?.matches('input,textarea')
    && (window.innerHeight < 490 || (viewport && viewport.height < window.innerHeight - 135));
  document.body.classList.toggle('typing', Boolean(typing));
  if (typing) document.activeElement.scrollIntoView({block:'center'});
}
window.visualViewport?.addEventListener('resize', adjustViewport);
document.addEventListener('focusin', adjustViewport);
document.addEventListener('focusout', () => requestAnimationFrame(adjustViewport));
let model, active, draft, stage = [], pane = 'repair', dirty = false, saving = false, sequence = 0;
let selectedIds, listPosition = 0, listLimit = 80;
let stale = false, offline = false, syncRun = 0, opening = false;
const syncInterval = 15000;
const picker=componentPicker({api,safe,revoke});
const fieldNames = { status: 'Status', components: 'Componentes trocados', diagnosis: 'Descrição do defeito ou reparo',
  notes: 'Observações', technician: 'Funcionário que reparou', tester: 'Testador' };

const pairTitle = u => 'ID ' + (u.sourceId || '—') + ' · NF Claro ' + (u.invoice || '—');
const describe = u => pairTitle(u) + ' · Serial ' + (u.serial || '—') + ' · ' + u.type;
const blocked = new WeakMap();
const driveRequests = new WeakMap();
function photoCount() {
  return new Set([...active.current.photos.map(p=>p.slot), ...(active.waiting || []), ...stage.map(p=>p.slot)]).size;
}
function reserved(slot) {
  return active.pending.includes(slot) || active.waiting?.includes(slot);
}
function driveNotice() {
  if (!active.waiting?.length) return '';
  const tried = driveRequests.get(active) === 'tried';
  return '<div class="driveNotice" role="status">' + (tried
    ? '<span>Há fotos pendentes no Drive.</span><button type="button" data-retry-drive>Tentar de novo</button>'
    : 'Buscando fotos no Drive…') + '</div>';
}
async function requestDrivePhotos(retry = false) {
  const target = active;
  if (stale || offline || !target?.waiting?.length || !target.tag) return;
  const state = driveRequests.get(target);
  if (state === 'loading' || state && !retry) return;
  driveRequests.set(target, 'loading');
  const banner = $('photos').querySelector('.driveNotice');
  if (banner) banner.textContent = 'Buscando fotos no Drive…';
  try {
    const fresh = await api(recordPath(target.unit.id, target.tag) + '&imagens=1');
    if (active !== target || stale || offline) return;
    if (fresh.tag !== target.tag || !sameBinding(fresh.unit,target.unit) || fresh.locked !== target.locked)
      return markStale();
    const photos = fresh.current.photos;
    const waiting = fresh.waiting || [];
    const pending = fresh.pending;
    const old = target.current.photos;
    // Apenas vagas em espera podem receber novos arquivos. Não sobrepor prévias locais.
    if (!old.every(p => photos.some(q => q.slot === p.slot && q.fileId === p.fileId)) ||
        photos.some(p => pending.includes(p.slot) || waiting.includes(p.slot) ||
          !target.waiting.includes(p.slot) && !old.some(q=>q.slot===p.slot)) ||
        new Set(photos.map(p=>p.slot)).size !== photos.length ||
        stage.some(p => pending.includes(p.slot) || waiting.includes(p.slot) || photos.some(q=>q.slot===p.slot)))
      return markStale('O vínculo das fotos mudou. Confira a ficha antes de salvar.');
    target.current.photos = photos;
    Object.assign(target, {pending, waiting, issues:fresh.issues || []});
  } catch (error) {
    if (active !== target) return;
    if ([401,403].includes(error.status)) return revoke();
    if ([404,409].includes(error.status)) return markStale();
  } finally {
    driveRequests.set(target, 'tried');
    const repaint = () => {
      if (active !== target || stale || offline) return;
      const y = window.scrollY;
      renderPhotos();
      $('tabs').querySelector('[aria-controls="photos"]').lastChild.textContent =
        'Fotos ' + photoCount() + '/' + model.customer.slots;
      if (pane === 'photos') window.scrollTo(0, y);
    };
    // Não revogar o endereço temporário de uma foto enquanto estiver ampliada.
    if (active === target && $('viewer').open) $('viewer').addEventListener('close', repaint, {once:true});
    else repaint();
  }
}
function checkModel(data) {
  if (data?.mode !== 'amostra' || !Array.isArray(data.units) || data.units.some(u=>u.type!=='Normal')) {
    throw Object.assign(new Error('A cópia de homologação não está disponível.'), {status:403});
  }
  const counts = new Map(), ids = new Map();
  const key = u => JSON.stringify([u.sourceId,u.invoice].map(v => String(v ?? '').trim()));
  for (const u of data.units) {
    const pair = key(u);
    counts.set(pair, (counts.get(pair) || 0) + 1);
    ids.set(u.id, (ids.get(u.id) || 0) + 1);
  }
  for (const u of data.units) {
    if (!String(u.sourceId ?? '').trim() || !String(u.invoice ?? '').trim() || !u.id) {
      blocked.set(u, 'Identificação incompleta. Confira a origem.');
    } else if (counts.get(key(u)) > 1 || ids.get(u.id) > 1) {
      blocked.set(u, 'ID e NF Claro repetidos. Confira a origem.');
    }
  }
  const stamp = $('copyDate');
  stamp.hidden = data.origin !== 'lote' || !Number.isFinite(Date.parse(data.copiedAt));
  stamp.textContent = stamp.hidden ? '' : 'Cópia de ' + date(data.copiedAt);
  return data;
}

function syncStatus(at) {
  const time = at && new Date(at).toLocaleTimeString('pt-BR');
  const source = 'cópia de homologação';
  const label = time ? 'Última consulta à ' + source + ' às ' + time + '. Atualizar agora'
    : 'Falha ao consultar a base. Dados podem estar desatualizados. Tentar de novo';
  $('syncNow').hidden = false;
  $('syncNow').dataset.state = time ? 'ok' : 'error';
  $('syncNow').title = label;
  $('syncNow').setAttribute('aria-label', label);
  $('syncState').textContent = time || 'Falha';
}
function stopSync() {
  ++syncRun;
  $('syncNow').setAttribute('aria-busy', 'false');
}
function markStale(message = 'A versão mudou. Seu rascunho foi mantido. Confira a ficha antes de salvar.') {
  picker.close();
  stale = message;
  $('save').disabled = true;
  $('refresh').hidden = false;
  notice(message,'red');
  // A foto que acompanhava a versão anterior pode ter perdido o vínculo.
  if ($('viewer').open) $('viewer').close();
  if ($('capture').open) $('capture').close();
  renderPhotos();
}
function connectionLost() {
  picker.close();
  stopSync();
  offline = true;
  syncStatus();
  if ($('viewer').open) $('viewer').close();
  if (active) {
    updateDirty();
    renderPhotos();
  }
}
const sameBinding = (a,b) => JSON.stringify(binding(a)) === JSON.stringify(binding(b));
function revoke() {
  if (!model) return;
  stopSync();
  document.querySelectorAll('dialog[open]').forEach(dialog => dialog.close());
  clearDetail();
  model = draft = null;
  $('workspace').replaceChildren();
  $('syncNow').hidden = true;
  $('init').hidden = false;
  $('init').textContent = 'Acesso encerrado. Reabra o aplicativo com uma sessão autorizada.';
}
function recordPath(id, tag) {
  return '/' + encodeURIComponent(id) + (tag ? '?at=' + encodeURIComponent(tag) : '');
}

// Uma resposta recebida depois de outra consulta, navegação ou gravação não
// pode substituir a ficha atual. Não recriar o formulário quando nada mudou.
async function synchronize(force = false) {
  if (!model || saving || opening) return false;
  if (!force && (document.hidden || $('syncNow').getAttribute('aria-busy') === 'true')) return false;
  const run = ++syncRun;
  $('syncNow').setAttribute('aria-busy','true');
  const atStart = active;
  const current = () => run === syncRun && !saving && !opening && active === atStart;
  try {
    const query = new URLSearchParams({ since:model.stamp });
    if (force) query.set('refresh', '1');
    const result = await api('?' + query);
    if (!current()) return false;
    const next = result.unchanged ? model : checkModel(result);
    if (next.mode !== model.mode || JSON.stringify(next.rights) !== JSON.stringify(model.rights)) {
      revoke();
      return false;
    }
    const row = active && next.units.find(x => x.id === active.unit.id);
    const moved = row && (blocked.has(row) || !sameBinding(row,active.unit));
    const changed = active && (moved || row?.tag !== active.tag);
    let fresh;
    if (changed && row && !moved && !dirty && !$('capture').open) {
      fresh = await api(recordPath(row.id, row.tag));
      if (!sameBinding(fresh.unit,row)) throw Error('Identificação alterada.');
      if (!current()) return false;
    }
    const recovered = offline;
    offline = false;
    syncStatus(result.checkedAt);
    if (!result.unchanged) {
      model = next;
      $('count').textContent = model.issues.length;
      $('report').hidden = !model.rights.review;
      if (selectedIds) selectedIds = new Set(locate(model.units, $('search').value).map(u => u.id));
      if ($('audit').open) $('audit').close();
      showList();
    }
    if (changed) {
      if ($('viewer').open) $('viewer').close();
      if (dirty || $('capture').open) {
        markStale(!row || moved ? 'A identificação mudou ou saiu da base. Rascunho mantido. Gravação bloqueada.' : undefined);
      } else if (!row || moved) {
        clearDetail();
        showList('O atendimento saiu da base ou a identificação mudou. Confira a peça novamente.');
      } else if (fresh) {
        showRecord(fresh, pane, 'Ficha atualizada na cópia de homologação.');
      }
    } else if (recovered && active) {
      renderPhotos();
      updateDirty();
    }
    return true;
  } catch (error) {
    if (!current()) return false;
    if ([401,403].includes(error.status)) revoke();
    else connectionLost();
    return false;
  } finally {
    if (run === syncRun) $('syncNow').setAttribute('aria-busy','false');
  }
}
$('syncNow').onclick = () => synchronize(true);
document.addEventListener('visibilitychange', () => {
  if (!document.hidden) synchronize();
});
addEventListener('pageshow', e => { if (e.persisted) synchronize(true); });
addEventListener('online', () => synchronize(true));
addEventListener('offline', connectionLost);
setInterval(() => synchronize(), syncInterval);
function badge(status) {
  const group = status === 'EM REPARO' ? 'blue' : ['REPARADO','TROCADO','SEM DEFEITO'].includes(status) ? 'green' : 'red';
  return `<span class="badge ${group}">${safe(status)}</span>`;
}
function candidates() {
  return selectedIds ? model.units.filter(u => selectedIds.has(u.id))
    : filterUnits(model.units, $('search').value).filter(u => !$('filter').value || u.status === $('filter').value);
}
function showList(message = '') {
  const rows = candidates();
  $('matches').textContent = rows.length + (rows.length === 1 ? ' atendimento' : ' atendimentos');
  $('listHint').hidden = !message && rows.length > 0;
  $('listHint').textContent = message || 'Nenhuma peça encontrada. Confira os identificadores e o filtro.';
  $('list').innerHTML = rows.slice(0,listLimit).map((u,i) => `<button data-id="${i}" aria-current="${active?.unit.id === u.id}" ${blocked.has(u) ? 'disabled' : ''}>
    <span class="row"><b>${safe(pairTitle(u))}</b>${badge(u.status)}</span>
    <span>Serial ${safe(u.serial)} · ${safe(u.type)} · ${safe(u.uf)}${Number.isInteger(u.photoCount) ? ' · ' + (u.photoCount === 1 ? '1 foto' : u.photoCount + ' fotos') : ''}</span>
    <small>${safe(u.description)}</small>
    ${blocked.has(u) ? '<small class="red">'+safe(blocked.get(u))+'</small>' : ''}
  </button>`).join('') + (rows.length > listLimit ? '<button type="button" data-more>Mostrar mais atendimentos</button>' : '');
}
function canLeave() {
  return !saving && (!dirty || confirm('Descartar as alterações ainda não salvas deste atendimento?'));
}
function clearDetail() {
  clearPhotos();
  picker.clear();
  stopSync();
  ++sequence;
  opening = stale = false;
  $('editor').inert = false;
  active = undefined;
  stage = [];
  dirty = false;
  $('workspace').classList.remove('view');
  $('detail').hidden = true;
  $('empty').hidden = false;
  $('photos').replaceChildren();
}
async function find(raw, scan) {
  if (!canLeave()) return;
  const request = ++sequence;
  if (!await synchronize(true) || sequence !== request) {
    if (sequence === request) showList('Não foi possível confirmar a peça na base. Tente novamente.');
    return;
  }
  const exact = locate(model.units, raw);
  $('filter').value = '';
  $('search').value = raw;
  listLimit = 80;
  selectedIds = scan || exact.length ? new Set(exact.map(u => u.id)) : null;
  const [unit] = exact;
  if (exact.length === 1 && exactPair(unit,raw) && !blocked.has(unit)) return openUnit(unit.id);
  clearDetail();
  showList(scan && !exact.length ? 'QR sem correspondência exata na cópia. Confira o ID e a NF Claro.'
    : candidates().length ? 'Confira o ID e a NF Claro e escolha o atendimento.' : '');
}
function onFilter() {
  listLimit = 80;
  if (!saving) {
    ++sequence;
    stopSync();
    opening = false;
    $('editor').inert = false;
  }
  selectedIds = null;
  if (!dirty && !saving && active && ($('search').value || !candidates().some(u => u.id === active.unit.id))) clearDetail();
  showList();
}
$('search').oninput = $('filter').onchange = onFilter;
$('searchForm').onsubmit = e => { e.preventDefault(); find($('search').value.trim(), false); };
$('list').onclick = e => {
  const button = e.target.closest('button');
  if (button?.hasAttribute('data-more')) {
    listLimit += 80;
    showList();
    return;
  }
  if (!button || button.disabled || !canLeave()) return;
  const row = candidates()[Number(button.dataset.id)];
  if (row && !blocked.has(row)) openUnit(row.id);
};
function closeDetail() {
  clearDetail();
  showList();
  window.scrollTo(0, listPosition);
}
$('back').onclick = () => {
  if (!canLeave()) return;
  if (history.state?.detail) {
    dirty = false;
    history.back();
  } else closeDetail();
};
addEventListener('popstate', () => {
  if (!active) return;
  if (!canLeave()) history.pushState({ detail: true }, '');
  else closeDetail();
});
addEventListener('beforeunload', e => {
  if (dirty) { e.preventDefault(); e.returnValue = true; }
});

async function openUnit(id, reopen = false) {
  stopSync();
  opening = true;
  const token = ++sequence;
  const before = active;
  $('listHint').textContent = 'Conferindo ID e NF Claro…';
  $('listHint').hidden = false;
  $('editor').inert = true;
  try {
    const row = model.units.find(u => u.id === id);
    if (!row || blocked.has(row)) throw new Error('Confira o ID e a NF Claro antes de abrir.');
    const result = await api(recordPath(id, reopen ? null : row.tag));
    if (token !== sequence || saving) return;
    if (!row || !sameBinding(result.unit,row) || (reopen && before && !sameBinding(result.unit,before.unit))) {
      if (dirty) {
        markStale('A peça mudou. Confira a identificação antes de sair do rascunho.');
        return;
      }
      clearDetail();
      showList('A identificação da peça mudou. Atualize a lista e localize a peça de novo.');
      return;
    }
    if (small.matches && !before) {
      listPosition = window.scrollY;
      if (!history.state?.detail) history.pushState({ detail: true }, '');
    }
    showRecord(result, reopen ? pane : 'repair');
    if (small.matches) window.scrollTo(0, 0);
  } catch (error) {
    if (token !== sequence) return;
    if ([401,403].includes(error.status)) return revoke();
    if (!dirty) clearDetail();
    showList(error.message);
    if (active) notice(error.message, 'red');
    if (!error.status) connectionLost();
  } finally {
    if (token === sequence) {
      opening = false;
      $('editor').inert = false;
    }
  }
}

const pairs = items => `<dl>${items.map(([k,v]) => `<div><dt>${safe(k)}</dt><dd>${safe(v || '—')}</dd></div>`).join('')}</dl>`;
function renderIdentity() {
  const { unit: u, current } = active;
  $('identity').innerHTML = `<div class="row head">
    <span class="chipIcon">${icon('chip')}</span>
    <div class="equipment"><small>${safe(u.client)} · ${safe(pairTitle(u))}</small><h2>${safe(u.description)}</h2></div>
    ${badge(current.fields.status)}</div>
    ${pairs([['Serial',u.serial],['Part number',u.partNumber],['Tipo de reparo',u.type],['Localização',u.location],
      ['NF Claro',u.invoice],['UF',u.uf]])}
    <details><summary>${icon('lock')} Identificação · somente leitura</summary>
    ${pairs([['ID Claro',u.sourceId],['Nº do equipamento',u.equipment],
      ['Documento de envio',u.document],['Recebimento',u.received?.split('-').reverse().join('/')],['Reparo anterior',u.previous]])}
    </details>`;
}

const editable = key => repairKeys.includes(key) ? model.rights.repair : model.rights.test;
function field(key) {
  const value = draft[key];
  if (model.mode === 'consulta') return `<label>${fieldNames[key]}<textarea rows="2" readonly>${safe(value)}</textarea></label>`;
  const attrs = `name="${key}" ${editable(key) ? '' : 'disabled'}`;
  let control;
  if (key === 'status') control = `<select ${attrs}>${options(model.customer.statuses.includes(value) ? model.customer.statuses : [value,...model.customer.statuses], value)}</select>`;
  else if (['technician','tester'].includes(key)) control = `<select ${attrs}><option value="">Selecione</option>${options(model.personnel, value)}</select>`;

  else control = `<textarea ${attrs} maxlength="2000" rows="3" placeholder="${key === 'notes' ? 'Informações adicionais' : 'Descreva o problema e o serviço executado'}">${safe(value)}</textarea>`;
  return `<label>${fieldNames[key]}${control}</label>`;
}

function showRecord(result, section, message) {
  active = result;
  stale = false;
  dirty = false;
  stage = [];
  draft = structuredClone(result.current.fields);
  const item = model.units.find(u => u.id === result.unit.id);
  Object.assign(item, result.unit, {status:draft.status,tag:result.tag});
  $('workspace').classList.add('view');
  $('search').blur();
  $('empty').hidden = true;
  $('detail').hidden = false;
  $('refresh').hidden = true;
  $('saveUnit').textContent = pairTitle(result.unit);
  showList();
  renderIdentity();
  $('repair').innerHTML = `<div class="grid">${field('status')}${field('technician')}</div><div id="componentBox"></div>
    <div class="grid">${field('diagnosis')}${field('notes')}</div>`;
  picker.mount(draft, editable('components'), updateDirty, () => !!active && !saving && !opening && !stale && !offline);
  const reading = (i, key, label, unit) => `<label class="number"><span class="sr">${label} do teste ${i+1}</span>
    <input name="${key}${i}" value="${safe(draft.tests[i][key])}" inputmode="decimal" placeholder="—"
      maxlength="16" ${model.rights.test ? '' : 'disabled'}><span>${unit}</span></label>`;
  $('tests').innerHTML = `<div class="readings"><b>Teste</b><b>Tensão</b><b>Corrente</b>
    ${draft.tests.map((_, i) => `<strong>0${i+1}</strong>${reading(i,'voltage','Tensão','Vdc')}${reading(i,'current','Corrente','A')}`).join('')}
    </div>${field('tester')}
    ${result.unit.type === 'Retrabalho' ? '<small>A aba de retrabalho não possui campo de testador. O testador fica salvo somente na homologação.</small>' : ''}`;
  renderPhotos();
  renderHistory();
  switchPane(section);
  const { repair, test, photo } = model.rights;
  $('save').hidden = !repair && !test && !photo;
  updateDirty();
  if (message) notice(message, 'green');
}

function switchPane(next) {
  pane = next;
  const total = photoCount();
  const items = [['repair', 'Reparo','repair'], ['tests','Testes','tests'],
    ['photos','Fotos ' + total + '/' + model.customer.slots,'camera'], ['history','Histórico','history']];
  $('tabs').innerHTML = items.map(([key, label, symbol]) => {
    $(key).hidden = pane !== key;
    return `<button type="button" aria-controls="${key}" aria-pressed="${pane === key}">${icon(symbol)}${label}</button>`;
  }).join('');
  if (next === 'photos') { loadPhotos(revoke); requestDrivePhotos(); }
}
$('tabs').onclick = e => {
  const button = e.target.closest('button');
  if (!button) return;
  switchPane(button.getAttribute('aria-controls'));
  $('tabs').querySelector('[aria-pressed=true]').focus({ preventScroll:true });
  if (small.matches && $('editor').getBoundingClientRect().top < 0)
    $('editor').scrollIntoView({ block:'start' });
};
function renderHistory() {
  const {current, history, unit} = active;
  if (model.mode === 'consulta') {
    $('history').textContent = 'Somente a ficha atual está disponível nesta consulta. O histórico da origem foi preservado.';
    return;
  }
  $('history').innerHTML = `<p>${safe(describe(unit))}</p>` +
    [current, ...history].map(r => `<details><summary>v${r.version} · ${date(r.at)} · ${safe(r.fields.status)}</summary>
      <p>${safe(r.actor)} · ${r.photos.length} foto(s)</p>
      ${pairs([...Object.entries(fieldNames).map(([k,label]) => [label, k==='components' ? componentSummary(r.fields) : r.fields[k]]),
        ...r.fields.tests.map((t,i) => ['Teste ' + (i+1), (t.voltage || '—') + ' Vdc / ' + (t.current || '—') + ' A'])])}
      </details>`).join('');
}

function photoUrl(p) {
  const u = active.unit;
  return p.data ? 'data:image/jpeg;base64,' + p.data :
    `/api/repairs/${encodeURIComponent(u.id)}/photos/${p.slot}?` + new URLSearchParams({ serial:u.serial, file:p.fileId, invoice:u.invoice, sourceId:u.sourceId });
}
function renderPhotos() {
  clearPhotos();
  const { pending, current, unit } = active;
  const report = (active.issues || []).filter(x=>x.slot).map(x=>'<p class="red">Foto ' + safe(x.slot) + ' · ' + safe(x.detail) + '</p>').join('');
  if (stale || offline) {
    $('photos').textContent = 'Fotos ocultas até confirmar a versão e os vínculos. As imagens em preparação permanecem no rascunho.';
    return;
  }
  $('photos').innerHTML = `<p>${safe(describe(unit))}</p>${driveNotice()}${report}<div class="slots">`
    + Array.from({ length: model.customer.slots }, (_, n) => {
      const slot = n+1;
      const p = [...stage, ...current.photos].find(x => x.slot === slot);
      if (p) return `<div><button class="thumb" type="button" data-view="${slot}" ${p.data ? "" : "disabled"}>
        <img alt="Foto ${slot} · ${safe(describe(unit))}" ${p.data ? "src" : "hidden data-path"}="${safe(photoUrl(p))}">
        ${slot} · ${p.data ? 'Prévia' : 'Carregando…'}</button>
        ${p.data ? `<button type="button" data-remove="${slot}" class="plain">Remover</button>` : ''}</div>`;
      const blocked = reserved(slot);
      return `<button type="button" data-slot="${slot}" ${blocked || !model.rights.photo ? 'disabled' : ''}>
        ${icon(blocked ? 'alert':'camera')} Foto ${slot}
        <small>${active.waiting?.includes(slot) ? 'Reservada' : blocked ? 'Em conferência' : model.rights.photo ? 'Adicionar' : 'Sem foto'}</small></button>`;
    }).join('') + '</div>';
  if (pane === 'photos') loadPhotos(revoke);
}
const capture = setupMedia(value => find(value, true), p => {
  if (stale || offline) return 'Confirme a versão da ficha antes de anexar fotos.';
  if (!active || !sameBinding(p.binding,active.unit))
    return 'O atendimento mudou. Abra a peça novamente.';
  if (stage.some(x => x.data === p.data)) return 'Foto repetida. Escolha outra imagem.';
  if (reserved(p.slot) || active.current.photos.some(x=>x.slot===p.slot))
    return 'Posição reservada. Confira a ficha.';
  stage.push(p);
  renderPhotos();
  switchPane('photos');
  updateDirty();
});
$('photos').onclick = e => {
  const data = e.target.closest('button')?.dataset;
  if (!data) return;
  if ('retryDrive' in data) return requestDrivePhotos(true);
  if (data.slot && !reserved(+data.slot)) capture(active.unit, +data.slot);
  if (data.remove) {
    stage = stage.filter(p => p.slot !== +data.remove);
    renderPhotos();
    switchPane('photos');
    updateDirty();
  }
  if (data.view && active) {
    const p = [...stage,...active.current.photos].find(x => x.slot === +data.view);
    $('photoTitle').textContent = 'Foto ' + p.slot + ' · ' + pairTitle(active.unit);
    const target = e.target.closest('button');
    const source = target.querySelector('img')?.getAttribute('src');
    if (!source || target.disabled || stale || offline) return;
    $('large').src = source;
    $('caption').textContent = [describe(active.unit), p.data ? 'Prévia local' : p.source].filter(Boolean).join(' · ');
    $('viewer').showModal();
  }
};
function notice(message, tone = '') {
  $('notice').textContent = message;
  $('notice').className = tone;
}
function updateDirty() {
  dirty = Boolean(stage.length || JSON.stringify(draft) !== JSON.stringify(active.current.fields));
  $('save').disabled = !dirty || saving || !!stale || offline || !!active.locked;
    if (active.locked) return notice('A origem mudou após o teste. A cópia anterior aguarda conferência.', 'red');
  if (stale) return notice(stale,'red');
  if (offline) return notice('Sem confirmação da base. Atualize para salvar.', 'red');
  const { repair, test, photo } = model.rights;
  notice(dirty ? 'Alterações não salvas' : !repair && !test && !photo ? 'Perfil de consulta · somente leitura'
    : !repair && test ? 'Edição liberada apenas para testes' : small.matches ? 'Versão ' + active.current.version
    : 'Versão ' + active.current.version + ' · ' + date(active.current.at));
}
$('editor').oninput = e => {
  const { name, value } = e.target;
  const reading = name.match(/^(voltage|current)(\d)$/);
  if (reading) {
    draft.tests[+reading[2]][reading[1]] = value;
    e.target.setAttribute('aria-invalid', String(!validReading(value)));
  } else if (name) draft[name] = value;
  updateDirty();
};
$('refresh').onclick = () => { if (canLeave()) openUnit(active.unit.id, true); };
$('editor').onsubmit = async e => {
  e.preventDefault();
  if (!dirty || saving || opening || stale || offline) return;
  const quantity=picker.invalid();
  if (quantity) {
    switchPane('repair');
    quantity.focus();
    notice('Informe uma quantidade positiva. Para peças, use um número inteiro.', 'red');
    return;
  }
  const invalid = $('tests').querySelector('[aria-invalid=true]');
  if (invalid) {
    switchPane('tests');
    invalid.focus();
    notice('Use um número com vírgula ou ponto, como 12,5.', 'red');
    return;
  }
  const { unit, current } = active;
  const fields = Object.fromEntries([...repairKeys,...testKeys]
    .filter(key => editable(key) && JSON.stringify(draft[key]) !== JSON.stringify(current.fields[key]))
    .map(key => [key,draft[key]]));
  if (model.rights.repair && JSON.stringify(draft.componentItems)!==JSON.stringify(current.fields.componentItems)) {
    fields.componentItems=draft.componentItems||[];
  }
  if (!confirm('Salvar na cópia de homologação?\n' + describe(unit) + '\nA base da Claro não será alterada.')) return;
  stopSync();
  ++sequence;
  saving = true;
  $('editor').inert = true;
  $('save').disabled = true;
  notice(stage.length ? 'Enviando fotos e registro…' : 'Salvando…');
  try {
    const result = await api('/' + encodeURIComponent(unit.id), { binding: binding(unit), version: current.version, tag:active.tag, fields, photos: stage });
    if (!model) return;
    if (!sameBinding(result.unit,unit)) {
      markStale('Não foi possível confirmar o atendimento salvo. Confira o ID e a NF Claro.');
      return;
    }
    showRecord(result, pane, 'Cópia salva · ' + pairTitle(unit) + ' · v' + result.current.version);
  } catch (error) {
    if (!model) return;
    if (error.status === 409 || error.status === 404) markStale(error.message);
    else if ([401,403].includes(error.status)) revoke();
    else {
      notice(error.message, 'red');
      $('refresh').hidden = false;
    }
  } finally {
    saving = false;
    if (model) {
      $('editor').inert = false;
      $('save').disabled = !dirty || !!stale || offline;
      if (!dirty) synchronize();
    }
  }
};

async function init() {
  try {
    model = checkModel(await api());
    syncStatus(model.checkedAt);
    $('profile').innerHTML = icon('user') + safe(model.profile);
    $('client').innerHTML = model.clients.map(c => `<option ${!c.enabled ? 'disabled' : ''}>${safe(c.name)}${c.enabled ? '' : ' · Em preparação'}</option>`).join('');
    $('filter').innerHTML = '<option value="">Todos os status</option>' + options(model.customer.statuses);
    $('report').hidden = !model.rights.review;
    $('count').textContent = model.issues.length;
    $('report').onclick = () => {
      const kinds = { ausencia:'Ausência', duplicidade:'Duplicidade', ambiguidade:'Ambiguidade', conflito:'Conflito' };
      $('issues').innerHTML = model.issues.map(x => {
        const row = model.units.find(u => u.id === x.id);
        const info = [row?.type, row?.serial && 'Serial ' + row.serial, x.slot && 'Foto ' + x.slot].filter(Boolean);
        return `<div><strong>${kinds[x.kind]} · ${safe(pairTitle(row || x))}</strong>
          <p>${safe(info.join(' · '))}</p>${safe(x.detail)}
          <p><small>${safe(x.source)}</small></p></div>`;
      }).join('') || 'Sem pendências.';
      $('audit').showModal();
    };
    $('init').hidden = true;
    $('workspace').hidden = false;
    showList();

  } catch (error) {
    $('init').textContent = error.message;
    const retry = document.createElement('button');
    retry.textContent = 'Tentar de novo';
    retry.onclick = init;
    $('init').append(retry);
  }
}
if (inPortal()) init();
