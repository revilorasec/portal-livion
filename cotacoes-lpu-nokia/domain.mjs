export const views = ['TopView', 'LowerView', 'FrontView', 'DetailView'];
export const brl = cents => cents == null ? '—' : (cents / 100).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });
export const dateLabel = day => day ? day.split('-').reverse().join('/') : 'Sem prazo';
export const today = () => new Date().toLocaleDateString('sv-SE', { timeZone: 'America/Sao_Paulo' });
export const key = value => String(value ?? '').trim().replace(/\s+/g, ' ').toUpperCase();
export const resultLabel = r => r.approved === true ? 'Ganho' : r.approved === false ? 'Perdido' : r.sent ? 'Aguardando' : 'Sem envio';
export const outcomes = {Ganho:'won', Perdido:'lost', Aguardando:'waiting', 'Sem envio':'unsent'};

export function cents(value) {
  const s = value.trim().replace(/^R\$\s*/,'');
  if (!s) return null;
  if (!/^(?:\d+|\d{1,3}(?:\.\d{3})+)(?:,\d{1,2})?$/.test(s) && !/^\d+\.\d{1,2}$/.test(s)) return NaN;
  const n = /^(\d+)\.\d{1,2}$/.test(s) ? s : s.replaceAll('.','').replace(',','.');
  const result = Math.round(Number(n) * 100);
  return result <= 2147483647 ? result : NaN;
}
export function urgency(r, day=today()) {
  if (!r.due || r.sent) return '';
  const days = (Date.parse(r.due) - Date.parse(day)) / 86400000;
  if (days < 0) return 'Vencido';
  return days === 0 ? 'Vence hoje' : days <= 3 ? 'Em ' + days + (days === 1 ? ' dia' : ' dias') : '';
}
export function byDate(a,b) {
  return (b.due || '').localeCompare(a.due || '') || b.id-a.id;
}
export function related(rows,pn,id) {
  return rows.filter(r => r.id !== id && key(r.pn) === key(pn)).sort(byDate);
}
export function groupBy(rows, tab, level, order='count') {
  const groups = new Map();
  for (const r of rows) {
    let name;
    if (tab === 'send') name = level ? r.due || '' : r.sent ? 'Cotados' : 'Não cotados';
    if (tab === 'maker') name = r.maker;
    if (tab === 'result') name = resultLabel(r);
    if (tab === 'pn') name = r.pn;
    const k = key(name);
    if (!groups.has(k)) groups.set(k, { name, items:[] });
    groups.get(k).items.push(r);
  }
  return [...groups.values()].sort((a,b) => {
    if (tab === 'send' && level) return b.name.localeCompare(a.name);
    if (tab === 'pn' && order==='count' && a.items.length!==b.items.length) return b.items.length-a.items.length;
    if (tab === 'result') return Object.keys(outcomes).indexOf(a.name)-Object.keys(outcomes).indexOf(b.name);
    return a.name.localeCompare(b.name,'pt-BR',{numeric:true});
  });
}
export const searchKey = text => key(text).normalize('NFD').replace(/[\u0300-\u036f]/g,'');
export function matches(r, search) {
  return searchKey([r.pn,r.maker,r.css||'Sem CSS',r.description,String(r.id).padStart(8,'0'),dateLabel(r.due),resultLabel(r),r.notes].join(' ')).includes(searchKey(search));
}

export const choiceLabel = (r,k) => k==='due' ? dateLabel(r.due) : k==='css' ? r.css || 'Sem CSS' : r[k];

// Text narrows the checked set. Checked alternatives within a category are ORed.
export function filterRows(rows, filters, day=today()) {
  const {search,selected={},sent,photo,deadline,from,to}=filters;
  const textFields=['pn','maker','css','due','description','notes','id'].filter(k=>filters[k]);
  const choices=Object.entries(selected).filter(([,values])=>values.length).map(([k,values])=>[k,new Set(values.map(key))]);
  const bounds=['price','tim','discount'].map(k=>[k,cents(filters[k+'Min']||''),cents(filters[k+'Max']||'')]);
  const matched=rows.filter(r=>{
    if (search && !matches(r,search)) return false;
    if (sent && r.sent!==(sent==='yes')) return false;
    if (deadline==='none' && r.due) return false;
    if (deadline==='late' && urgency(r,day)!=='Vencido') return false;
    if (deadline==='soon' && (!r.due || r.due<day || !urgency(r,day))) return false;
    if (from && (!r.due || r.due<from)) return false;
    if (to && (!r.due || r.due>to)) return false;
    if (photo==='none' && r.photos.length) return false;
    if (photo==='any' && !r.photos.length) return false;
    if (photo==='all' && r.photos.length!==views.length) return false;
    if (photo==='partial' && (!r.photos.length || r.photos.length===views.length)) return false;
    if (views.includes(photo) && !r.photos.includes(photo)) return false;
    for (const [k,min,max] of bounds) {
      if (min!==null && !(r[k]!=null && r[k]>=min)) return false;
      if (max!==null && !(r[k]!=null && r[k]<=max)) return false;
    }
    for (const k of textFields) {
      const value=k==='id'?String(r.id).padStart(8,'0'):choiceLabel(r,k);
      if (!searchKey(value).includes(searchKey(filters[k]))) return false;
    }
    return choices.every(([k,values])=>values.has(key(k==='result'?resultLabel(r):choiceLabel(r,k))));
  });
  if (!filters.repeated) return matched;
  const counts=new Map();
  for (const row of matched) {
    const pn=key(row.pn);
    counts.set(pn,(counts.get(pn)||0)+1);
  }
  return matched.filter(row=>counts.get(key(row.pn))>1);
}
