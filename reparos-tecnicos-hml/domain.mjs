export const repairKeys = ['status', 'components', 'diagnosis', 'notes', 'technician'];
export const testKeys = ['tests', 'tester'];
export const identifiers = ['sourceId', 'serial', 'equipment'];
export const bindingKeys = ['id', 'sourceId', 'unitId', 'serial', 'client', 'type', 'invoice'];

export function binding(unit) {
  return Object.fromEntries(bindingKeys.map(k => [k, unit[k]]));
}

// A pesquisa tolera termos parciais. A seleção automática requer o par exato.
const value = v => String(v ?? '').trim();
const single = (u,raw) => identifiers.some(k => value(u[k]) === raw);
export function exactPair(unit, raw) {
  if (typeof raw !== 'string') return false;
  const parts = raw.split('|');
  return parts.length === 2 && Boolean(parts[0] && parts[1])
    && value(unit.sourceId) === parts[0] && value(unit.invoice) === parts[1] && !single(unit,raw);
}
export function locate(units, raw) {
  if (typeof raw !== 'string' || !raw.trim()) return [];
  return units.filter(u => exactPair(u,raw) || single(u,raw));
}
export function filterUnits(units, raw) {
  const normalize = s => value(s).normalize('NFD').replace(/\p{M}/gu, '').toLocaleLowerCase('pt-BR');
  const query = value(raw);
  if (!query) return units;
  if (query.includes('|')) return locate(units,query);
  const words = query.split(/\s+/);
  if (words.length === 2) {
    const matches = units.filter(u => value(u.sourceId) === words[0] && value(u.invoice) === words[1]);
    if (matches.length) return matches;
  }
  const keys = [...identifiers,'invoice','document','partNumber','uf','description','location','type'];
  return units.filter(u => words.every(w => keys.some(k => normalize(u[k]).includes(normalize(w)))));
}

export class Problem extends Error {
  constructor(status, message) {
    super(message);
    this.status = status;
  }
}

export function ensure(ok, message, status = 422) {
  if (!ok) throw new Problem(status, message);
}

export function keysOnly(value, keys) {
  ensure(value && typeof value === 'object' && !Array.isArray(value)
    && Object.keys(value).every(k => keys.includes(k)), 'Campo desconhecido ou protegido.');
}

export function validReading(value) {
  return typeof value === 'string' && (value === '' || /^[-+]?\d{1,8}([.,]\d{1,6})?$/.test(value));
}

export function revisedFields(previous, changes, rights, customer, people) {
  keysOnly(changes, [...repairKeys, ...testKeys]);
  const out = structuredClone(previous);
  for (const [key, value] of Object.entries(changes)) {
    ensure(repairKeys.includes(key) ? rights.repair : rights.test, 'Perfil sem permissão para este campo.', 403);
    if (key === 'tests') {
      ensure(Array.isArray(value) && value.length === customer.measurements, 'Informe os três testes.');
      out.tests = value.map((pair, i) => {
        keysOnly(pair, ['voltage', 'current']);
        ensure(validReading(pair.voltage) && validReading(pair.current),
          'Confira a tensão e a corrente no teste ' + (i+1) + '.');
        return { voltage: pair.voltage, current: pair.current };
      });
    } else {
      ensure(typeof value === 'string' && value.length <= 2000, 'Texto inválido ou acima de 2.000 caracteres.');
      if (key === 'status') ensure(customer.statuses.includes(value), 'Status inválido para o cliente.');
      if (['technician','tester'].includes(key)) ensure(!value || people.includes(value), 'Selecione um funcionário da lista.');
      out[key] = value;
    }
  }
  return out;
}
