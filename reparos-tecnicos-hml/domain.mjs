export const repairKeys = ['status', 'components', 'diagnosis', 'notes', 'technician'];
export const testKeys = ['tests', 'tester'];
export const identifiers = ['id', 'sourceId', 'unitId', 'serial', 'equipment'];
export const bindingKeys = ['id', 'sourceId', 'unitId', 'serial', 'client', 'type'];

export function binding(unit) {
  return Object.fromEntries(bindingKeys.map(k => [k, unit[k]]));
}

// QR é um identificador exato, nunca uma URL para navegar nem um filtro parcial.
export function locate(units, raw) {
  if (typeof raw !== 'string' || !raw.trim()) return [];
  return units.filter(unit => identifiers.some(k => unit[k] === raw.trim()));
}

export function filterUnits(units, raw) {
  const normalize = s => String(s ?? '').normalize('NFD').replace(/\p{M}/gu, '').toLocaleLowerCase('pt-BR');
  const query = normalize(raw.trim());
  return units.filter(u => [...identifiers,'invoice','document','partNumber','uf','description','location','type']
    .some(k => normalize(u[k]).includes(query)));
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
