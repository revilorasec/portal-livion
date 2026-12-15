/* Finalidades de saída: catálogo compartilhado, sem alterar o histórico. */
(() => {
  'use strict';
  const legacy = {
    CONSUMO_INTERNO: 'Consumo interno', PROJETO: 'Projeto',
    MANUTENCAO: 'Manutenção', LABORATORIO_TESTE: 'Laboratório / teste',
    PERDA_AVARIA: 'Perda / avaria', EXPEDICAO: 'Expedição'
  };
  const codeFor = label => Object.keys(legacy).find(code => legacy[code] === label) || label;
  const purposes = () => (D.catalog || []).filter(item => item.option_type === 'PURPOSE' && item.active !== false);
  window.inventoryPurposeOptions = () => '<option value="">Selecione a finalidade…</option>' +
    purposes().map(item => `<option value="${esc(codeFor(item.value))}">${esc(item.value)}</option>`).join('');

  const originalContext = movementContext;
  movementContext = movement => movement.purpose ? (legacy[movement.purpose] || movement.purpose) : originalContext(movement);

  const originalLists = renderLists;
  renderLists = function () {
    originalLists();
    const grid = $('cadastros')?.querySelector('.grid');
    if (!grid) return;
    $('purposesCard')?.remove();
    const card = document.createElement('div');
    card.id = 'purposesCard';
    card.className = 'card registry-card locations-card';
    const canManage = !!D.permissions?.product;
    card.innerHTML = `<div class="registry-head"><div><h3>Finalidades de saída</h3><div class="sub">Motivos das retiradas de estoque</div></div></div>
      ${canManage ? '<form class="catalog-add" id="purposeAddForm"><input id="newPurpose" placeholder="Nova finalidade" maxlength="120" required aria-label="Nova finalidade"><button class="btn" type="submit">Adicionar</button></form>' : ''}
      <div class="registry-list location-list">${purposes().map(item => `<div class="location-row"><b>${esc(item.value)}</b>${canManage ? `<button class="icon-button" data-disable-purpose="${esc(item.option_id)}" title="Desativar finalidade" aria-label="Desativar ${esc(item.value)}">×</button>` : ''}</div>`).join('') || '<div class="empty compact-empty">Nenhuma finalidade cadastrada.</div>'}</div>
      <small class="muted">Desativar remove a opção das próximas saídas e preserva o histórico.</small>`;
    grid.appendChild(card);
    const save = async (button, body) => {
      button.disabled = true;
      try {
        await api('/catalog-option', {method: 'POST', body: JSON.stringify(body)});
        await reload();
      } catch (error) {
        flash(error.message || 'Não foi possível salvar a finalidade.');
      } finally { button.disabled = false; }
    };
    card.querySelector('form')?.addEventListener('submit', event => {
      event.preventDefault();
      const value = $('newPurpose').value.trim();
      if (value) save(event.submitter || card.querySelector('[type="submit"]'), {option_type: 'PURPOSE', value});
    });
    card.querySelectorAll('[data-disable-purpose]').forEach(button => {
      button.onclick = () => {
        const item = purposes().find(option => option.option_id === button.dataset.disablePurpose);
        if (item) save(button, {...item, active: false});
      };
    });
  };
  // Bootstrap may finish before this script arrives on a fast connection.
  if (D) renderLists();
})();
