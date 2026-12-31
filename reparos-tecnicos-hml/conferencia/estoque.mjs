// Projeção somente de leitura do bootstrap do Estoque. D.recent já contém os
// product_id canônicos das mesclagens. Não procurar por PN, nome ou e-mail.
const excluded = new Set(['MIGRACAO', 'MIGRACAO_CONCILIACAO', 'CADASTRO_MESCLAGEM']);
const text = value => typeof value === 'string' ? value.trim() : '';
const key = value => text(value) === value ? value : '';
const code = value => text(value).toUpperCase();

function quantity(value) {
  if (typeof value !== 'number' && !(typeof value === 'string' && /^\d+(?:\.\d+)?$/.test(value))) return null;
  const n = Number(value);
  return n > 0 && Number.isFinite(n) && n <= Number.MAX_SAFE_INTEGER ? n : null;
}

function instant(value) {
  if (!/^\d{4}-\d\d-\d\dT\d\d:\d\d(?::\d\d(?:\.\d+)?)?(?:Z|[+-]\d\d:\d\d)$/.test(text(value))) return null;
  const time = Date.parse(value);
  if (!Number.isFinite(time)) return null;
  const day = value.slice(0, 10);
  if (new Date(day + 'T00:00:00Z').toISOString().slice(0, 10) !== day) return null;
  return new Date(time).toISOString();
}

function registry(rows, column) {
  const byId = new Map();
  for (const row of rows) {
    const id = key(row?.[column]);
    if (id) byId.set(id, byId.has(id) ? null : row);
  }
  return byId;
}

function opposite(a, b) {
  return (a === 'SAIDA' && b === 'ENTRADA') || (a === 'ENTRADA' && b === 'SAIDA');
}

// Comparar somente os dados da movimentação relevantes para a conciliação.
function signature(row) {
  return JSON.stringify([row.movement_type, row.product_id, row.requester_id,
    quantity(row.quantity), instant(row.occurred_at), row.purpose, row.reversal_of,
    row.source, row.idempotency_key, row.unit, row.base_unit]);
}

export function stockEvents(D) {
  const withdrawals = [];
  // A API ainda não define uma devolução física vinculada à retirada. Entradas,
  // ajustes, compras e estornos contábeis não são evidência de devolução.
  const returns = [];
  if (![D?.stock, D?.requesters, D?.recent].every(Array.isArray)) {
    return { withdrawals, returns, alerts: ['Dados incompletos do Estoque. Atualize a consulta antes de conferir.'] };
  }
  const people = registry(D.requesters, 'requester_id');
  const products = registry(D.stock, 'product_id');
  const alerts = new Set();
  const moves = new Map(), byReplay = new Map(), reversals = new Map();
  const blocked = new Set();
  const duplicate = 'Movimentações duplicadas ou conflitantes requerem conferência.';
  const invalid = 'Há saídas com identificação, data ou quantidade inválida fora do cálculo.';
  const uncertain = 'Há saídas sem vínculo único de solicitante, produto ou unidade fora do cálculo.';
  const reversal = 'Estornos sem correspondência exata foram separados para conferência.';
  for (const row of D.recent) {
    if (excluded.has(code(row?.source))) continue;
    const id = key(row?.movement_id);
    const target = key(row?.reversal_of);
    if (target) {
      if (!reversals.has(target)) reversals.set(target, new Set());
      reversals.get(target).add(id);
    }
    if (!id) {
      if (row?.movement_type === 'SAIDA' || !row) alerts.add(invalid);
      if (target) alerts.add(reversal);
      continue;
    }
    if (moves.has(id)) {
      alerts.add(duplicate);
      if (signature(moves.get(id)) !== signature(row)) blocked.add(id);
    } else moves.set(id, row);
    const replay = key(row.idempotency_key);
    if (replay && byReplay.has(replay) && byReplay.get(replay) !== id) {
      alerts.add(duplicate);
      blocked.add(id);
      blocked.add(byReplay.get(replay));
    } else if (replay) byReplay.set(replay, id);
  }

  // O SQL garante unicidade de reversal_of, mas não garante equivalência de
  // produto, pessoa, quantidade ou sentido. Não classificar pares duvidosos.
  for (const [target, ids] of reversals) {
    const a = moves.get(target);
    const [id] = ids;
    const b = moves.get(id);
    const match = ids.size === 1 && a && b && !blocked.has(target) && !blocked.has(id)
      && !a.reversal_of && !reversals.has(id) && opposite(a.movement_type, b.movement_type)
      && key(a.requester_id) && a.requester_id === b.requester_id
      && key(a.product_id) && a.product_id === b.product_id
      && quantity(a.quantity) && quantity(a.quantity) === quantity(b.quantity)
      && instant(a.occurred_at) && instant(b.occurred_at) >= instant(a.occurred_at)
      && [a.unit, a.base_unit, b.unit, b.base_unit].every(unit =>
        !unit || code(unit) === code(products.get(a.product_id)?.unit));
    if (!match) alerts.add(reversal);
  }

  for (const [id, row] of moves) {
    if (row.movement_type !== 'SAIDA' || blocked.has(id) || reversals.has(id)) continue;
    if (row.reversal_of != null && row.reversal_of !== '') {
      if (!key(row.reversal_of)) alerts.add(reversal);
      continue;
    }
    const qty = quantity(row.quantity), at = instant(row.occurred_at);
    if (!qty || !at) { alerts.add(invalid); continue; }
    const personId = key(row.requester_id), productId = key(row.product_id);
    const person = text(people.get(personId)?.name), product = products.get(productId);
    const unit = text(product?.unit);
    if (!person || !product || !unit || [row.unit, row.base_unit].some(u => u && code(u) !== code(unit))) {
      alerts.add(uncertain);
      continue;
    }
    withdrawals.push({
      id, at, qty, personId, person, productId, pn: text(product.pn),
      description: text(product.description), unit, purpose: text(row.purpose)
    });
  }
  return { withdrawals, returns, alerts: [...alerts] };
}
