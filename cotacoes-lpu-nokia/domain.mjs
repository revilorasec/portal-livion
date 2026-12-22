export const views = ['TopView', 'LowerView', 'FrontView', 'DetailView'];
export const brl = cents => cents == null ? '—' : (cents / 100).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });
export const dateLabel = day => day ? day.split('-').reverse().join('/') : 'Sem prazo';
export const today = () => new Date().toLocaleDateString('sv-SE', { timeZone: 'America/Sao_Paulo' });
export const key = value => String(value ?? '').trim().replace(/\s+/g, ' ').toUpperCase();
export const resultLabel = r => r.approved === true ? 'Ganho' : r.approved === false ? 'Perdido' : r.sent ? 'Aguardando' : 'Sem envio';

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
export function groupBy(rows, tab, level) {
  const groups = new Map();
  for (const r of rows) {
    let name;
    if (tab === 'send') name = level ? r.due || '' : r.sent ? 'Cotados' : 'Não cotados';
    if (tab === 'maker') name = r.maker;
    if (tab === 'result') name = r.approved == null ? 'Sem resultado' : resultLabel(r);
    if (tab === 'pn') name = r.pn;
    const k = key(name);
    if (!groups.has(k)) groups.set(k, { name, items:[] });
    groups.get(k).items.push(r);
  }
  return [...groups.values()].sort((a,b) => {
    if (tab === 'send' && level) return b.name.localeCompare(a.name);
    return a.name.localeCompare(b.name,'pt-BR',{numeric:true});
  });
}
export const searchKey = text => key(text).normalize('NFD').replace(/[\u0300-\u036f]/g,'');
export function matches(r, search) {
  return searchKey([r.pn,r.maker,r.css,r.description,String(r.id).padStart(8,'0'),dateLabel(r.due)].join(' ')).includes(searchKey(search));
}
