export const APP = 'cotacoes-lpu-nokia';
export const views = ['TopView', 'LowerView', 'FrontView', 'DetailView'];
export function check(condition, code = 'INVALID') {
  if (!condition) throw new Error(code);
}
export function permissions(context) {
  const can = action => context.administrator === true ||
    (Array.isArray(context.actions) && context.actions.includes(APP + '.' + action));
  check(context.authenticated && context.user?.email && context.userType === 'INTERNO' &&
    Array.isArray(context.apps) && context.apps.includes(APP) &&
    (context.administrator || ['LIVION','RHCS','*'].some(c => context.companies?.includes(c))) &&
    can('visualizar'), 'FORBIDDEN');
  return { edit: can('editar'), access: can('acesso') };
}
export function validId(id) {
  check(Number.isInteger(id) && id > 0 && id < 2147483647);
  return id;
}
function field(s, length, required = false) {
  check(typeof s === 'string' && s.length <= length && (!required || s.trim()));
  return s.trim();
}
export function normalize(raw, rights, existing) {
  check(rights.edit, 'FORBIDDEN');
  const { css, due, pn, description, maker, tim, discount, sent, approved, notes } = raw;
  const row = {
    css:field(css,64,!existing || !!existing.css), due, pn:field(pn,120,true),
    description:field(description,500,true), maker:field(maker,180,true),
    tim, discount, sent, approved, notes:field(notes,4000)
  };
  if (due !== null) {
    check(typeof due === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(due) &&
      Number.isFinite(Date.parse(due)) && new Date(due).toISOString().startsWith(due));
  }
  check(tim === null || (Number.isInteger(tim) && tim >= 0 && tim <= 2147483647));
  check(Number.isInteger(discount) && discount >= 0 && discount <= (tim ?? 0));
  check(typeof sent === 'boolean' && (approved === null || typeof approved === 'boolean'));
  // Retain historical non-submissions marked lost, without inventing a new result.
  check(sent || approved === null || (!existing?.sent && existing?.approved === false && approved === false));
  if (raw.access_data !== undefined) {
    check(rights.access, 'FORBIDDEN');
    const a = raw.access_data;
    const url = field(a.url,2048);
    if (url) {
      check(/^https?:\/\/\S+$/i.test(url) && URL.canParse(url) && !new URL(url).username && !new URL(url).password);
    }
    check(typeof a.password === 'string' && a.password.length <= 256);
    Object.assign(row, {access_data:{url, label:field(a.label,256), password:a.password}});
  }
  return row;
}
export function photoType(bytes) {
  if (bytes[0] === 255 && bytes[1] === 216 && bytes[2] === 255) return 'image/jpeg';
  if (bytes.slice(0,8).join() === '137,80,78,71,13,10,26,10') return 'image/png';
  if (String.fromCharCode(...bytes.slice(0,4), ...bytes.slice(8,12)) === 'RIFFWEBP') return 'image/webp';
  throw new Error('PHOTO');
}
