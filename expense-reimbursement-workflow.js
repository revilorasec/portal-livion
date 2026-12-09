// Reimbursement queues use the existing expense ledger and private attachments API.
function approvedReimbursementExpenses() {
  return (typeof overviewRows==='function'?overviewRows():expenses).filter(x => x.reimbursable && Number(x.pending_amount) > 0 &&
    ['APROVADA', 'AGUARDANDO_REEMBOLSO', 'PARCIALMENTE_REEMBOLSADA'].includes(x.status) &&
    (!x.modification_state || x.modification_state === 'NONE'));
}
function reimbursementGroups(rows, key, amount) {
  const groups = new Map();
  for (const row of rows) {
    const id = String(row[key]);
    if (!groups.has(id)) groups.set(id, {id, rows: [], total: 0});
    const g = groups.get(id); g.rows.push(row); g.total += Math.round(Number(row[amount] || 0) * 100);
  }
  return [...groups.values()].sort((a, b) => user(a.id).localeCompare(user(b.id), 'pt-BR'));
}
function reimbursementPeople(target, rows, key, amount, open, empty) {
  const groups = reimbursementGroups(rows, key, amount);
  $(target).innerHTML = groups.map((g, i) => `<button class="rowcard person-queue" data-person-index="${i}"><span><b>${esc(user(g.id))}</b><br><small>${g.rows.length} registro(s) · Abrir detalhes</small></span><b>${money(g.total / 100)}</b></button>`).join('') || `<div class="empty">${empty}</div>`;
  $(target).querySelectorAll('[data-person-index]').forEach(el => el.onclick = () => open(groups[Number(el.dataset.personIndex)].id));
}
function renderApprovals() {
  const rows = (typeof overviewRows==='function'?overviewRows():expenses).filter(x => ['ENVIADA_PARA_APROVACAO', 'EM_ANALISE'].includes(x.status) || ['EDIT_REQUESTED', 'DELETE_REQUESTED'].includes(x.modification_state));
  reimbursementPeople('approvalList', rows, 'paid_by_user_id', 'requested_amount', id => {
    $('modalTitle').textContent = 'Aprovações · ' + user(id);
    $('modalBody').innerHTML = rows.filter(x => String(x.paid_by_user_id) === id).map((x, i) => `<button class="rowcard person-queue ${expenseVisualClass(x)}" data-approval-id="${esc(x.expense_id)}"><span><b>${esc(x.description)}</b><br><small>${esc(company(x.company_key))} · ${dt(x.incurred_at)} · ${expenseBadges(x)}</small></span><b>${money(x.requested_amount)}</b></button>`).join('');
    $('modalActions').innerHTML = '<button class="btn" id="queueClose">Fechar</button>';
    $('queueClose').onclick = hideModal;
    $('modalBody').querySelectorAll('[data-approval-id]').forEach(el => el.onclick = () => openExpense(by(expenses, el.dataset.approvalId, 'expense_id')));
    showModal();
  }, 'Nada aguardando aprovação.');
}
function renderReimbursements() {
  reimbursementPeople('reimbList', approvedReimbursementExpenses(), 'paid_by_user_id', 'pending_amount', id => openReimbursementPerson(id), 'Nenhum reembolso aprovado pendente.');
  reimbursementPeople('paidList', typeof overviewPayments==='function'?overviewPayments():reimbursements, 'payee_user_id', 'payment_amount', id => openReimbursementPerson(id, true), 'Nenhum pagamento registrado.');
}
function reimbursementPurchaseRows(rows) {
  return rows.map(x => ({
    'ID da despesa': x.expense_id, Empresa: company(x.company_key), Pessoa: user(x.paid_by_user_id),
    'Data da compra': dt(x.incurred_at), Descrição: x.description, Fornecedor: x.vendor_name || '',
    'CNPJ/CPF': x.vendor_document || '', Endereço: x.vendor_address || x.fiscal_data?.address || '',
    'Itens da compra': (x.fiscal_data?.items || []).join('; '), Categoria: categoryLabel(x.category_id),
    'Centro de custo': costCenterLabel(x.cost_center_id), Projeto: projectLabel(x.project_id), Evento: eventLabel(x.event_id),
    'Forma de pagamento da compra': paymentMethodLabel(x.payment_method_id),
    'Banco / conta da compra': expenseBankAccountLabel(x), Cartão: expenseCardReportLabel(x),
    Solicitado: Number(x.requested_amount || 0), Aprovado: Number(x.approved_amount || 0),
    Reembolsado: Number(x.reimbursed_amount || 0), Pendente: Number(x.pending_amount || 0),
    Status: labels[x.status] || x.status, 'Observação do ajuste': x.adjustment_reason || '',
    'Anexos da compra': (x.attachments || []).map(a => a.original_name || a.attachment_type).join('; ')
  }));
}
function reimbursementPaidRows(payments) {
  return payments.flatMap(r => (r.items?.length ? r.items : [{}]).map(item => {
    const x = by(expenses, item.expense_id, 'expense_id');
    return {...(x ? reimbursementPurchaseRows([x])[0] : {'ID da despesa': item.expense_id || '', Descrição: 'Despesa indisponível na consulta atual'}),
      Pessoa: user(r.payee_user_id), Empresa: company(r.company_key), 'ID do pagamento': r.reimbursement_id,
      'Data do pagamento': dt(r.paid_at), 'Valor pago nesta compra': Number(item.amount || 0),
      'Total do pagamento': Number(r.payment_amount || 0), 'Forma do reembolso': r.payment_method || '',
      'Banco do reembolso': r.bank_name || '', Transação: r.transaction_id || '', 'Observações do pagamento': r.notes || '',
      'Comprovante do pagamento': r.attachments?.length ? r.attachments.map(a => a.original_name).join('; ') : 'Comprovante não anexado'};
  }));
}
function reimbursementReport(id, paid, pdf = false) {
  if(typeof guardExpensePerson==='function'&&!guardExpensePerson(id))return;
  if (!B.permissions.export) return;
  const rows = paid ? reimbursementPaidRows((typeof overviewPayments==='function'?overviewPayments():reimbursements).filter(r => String(r.payee_user_id) === String(id))) : reimbursementPurchaseRows(approvedReimbursementExpenses().filter(x => String(x.paid_by_user_id) === String(id)));
  const title = (paid ? 'Pagamentos' : 'Reembolso aprovado') + ' · ' + user(id);
  if (!pdf) {
    const wb = XLSX.utils.book_new(), sheet = XLSX.utils.json_to_sheet(rows);
    sheet['!cols'] = Object.keys(rows[0] || {}).map(() => ({wch: 24}));
    XLSX.utils.book_append_sheet(wb, sheet, paid ? 'Pagamentos' : 'Reembolso aprovado');
    const summary = [{Pessoa: user(id), Etapa: paid ? 'Pago' : 'Reembolso aprovado', 'Total (R$)': (paid ? (typeof overviewPayments==='function'?overviewPayments():reimbursements).filter(r => String(r.payee_user_id) === String(id)).reduce((s,r)=>s+Math.round(Number(r.payment_amount)*100),0) : approvedReimbursementExpenses().filter(x=>String(x.paid_by_user_id)===String(id)).reduce((s,x)=>s+Math.round(Number(x.pending_amount)*100),0))/100}];
    XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(summary), 'Resumo');
    XLSX.writeFile(wb, `${paid ? 'Pago' : 'Reembolso_Aprovado'}_${String(user(id)).replace(/[^\p{L}\p{N} _-]/gu, '_')}.xlsx`);
    return;
  }
  const win = window.open('', '_blank');
  if (!win) return alert('Permita abrir a janela do relatório para salvar o PDF.');
  win.opener = null;
  win.document.write(`<!doctype html><html lang="pt-BR"><meta charset="utf-8"><title>${esc(title)}</title><style>body{font:12px Arial;color:#172033;margin:24px}article{break-inside:avoid;border:1px solid #ccc;padding:12px;margin:12px 0}p{margin:5px 0}h1{font-size:22px}button{padding:10px}@media print{button{display:none}}@page{size:A4;margin:15mm}</style><h1>${esc(title)}</h1><p>Livion · Emitido em ${esc(dt(new Date()))}</p><p>Na impressão, escolha Salvar como PDF.</p><button onclick="window.print()">Imprimir / Salvar PDF</button>${rows.map(row => `<article>${Object.entries(row).map(([k,v]) => `<p><b>${esc(k)}:</b> ${esc(typeof v === 'number' ? money(v) : v)}</p>`).join('')}</article>`).join('')}</html>`);
  win.document.close(); win.focus(); win.print();
}
function paymentProofLinks(r) {
  return (r.attachments || []).filter(a => a.url).map(a => `<a class="btn" href="${esc(a.url)}" target="_blank" rel="noopener">Comprovante: ${esc(a.original_name || 'Abrir')}</a>`).join('') || '<p class="payment-note">Comprovante não anexado.</p>';
}
function openReimbursementPerson(id, paid = false) {
  if(typeof guardExpensePerson==='function'&&!guardExpensePerson(id))return;
  const rows = approvedReimbursementExpenses().filter(x => String(x.paid_by_user_id) === String(id));
  const payments = (typeof overviewPayments==='function'?overviewPayments():reimbursements).filter(r => String(r.payee_user_id) === String(id));
  $('modalTitle').textContent = (paid ? 'Pago' : 'Reembolso aprovado') + ' · ' + user(id);
  $('modalBody').innerHTML = paid ? payments.map(r => `<article class="card"><h4>${dt(r.paid_at)} · ${money(r.payment_amount)}</h4><p>${esc(company(r.company_key))} · ${esc(r.payment_method || '')} · ${esc(r.bank_name || '')}</p><p>Transação: ${esc(r.transaction_id || '—')}</p>${(r.items || []).map(i => {const x=by(expenses,i.expense_id,'expense_id');return `<button class="rowcard person-queue" data-purchase="${esc(i.expense_id)}" ${x?'':'disabled'}><span>${esc(x?.description || 'Despesa ' + i.expense_id)}<br><small>${x?dt(x.incurred_at):'Detalhes indisponíveis na consulta atual'}</small></span><b>${money(i.amount)}</b></button>`}).join('')}${r.notes?`<p>${esc(r.notes)}</p>`:''}${paymentProofLinks(r)}${B.permissions.reimburse?`<button class="btn" data-proof="${esc(r.reimbursement_id)}">Anexar comprovante</button>`:''}</article>`).join('') : `<p><b>Saldo a reembolsar: ${money(rows.reduce((s,x)=>s+Math.round(Number(x.pending_amount)*100),0)/100)}</b></p>` + rows.map(x => `<article class="card"><h4>${esc(x.description)} · ${money(x.pending_amount)}</h4>${Object.entries(reimbursementPurchaseRows([x])[0]).filter(([k])=>!['Descrição','ID da despesa'].includes(k)).map(([k,v])=>`<p><b>${esc(k)}:</b> ${esc(typeof v==='number'?money(v):v)}</p>`).join('')}<div class="actions">${(x.attachments||[]).filter(a=>a.url).map(a=>`<a class="btn" href="${esc(a.url)}" target="_blank" rel="noopener">${esc(a.original_name||'Anexo da compra')}</a>`).join('')}</div></article>`).join('');
  $('modalActions').innerHTML = '<button class="btn" id="queueClose">Fechar</button>' + (B.permissions.export?'<button class="btn" id="queueXlsx">Excel XLSX</button><button class="btn" id="queuePdf">PDF</button>':'') + (!paid && rows.length && B.permissions.reimburse?'<button class="btn good" id="queuePay">Marcar como pago</button>':'');
  $('queueClose').onclick = hideModal;
  if ($('queueXlsx')) $('queueXlsx').onclick = () => reimbursementReport(id, paid);
  if ($('queuePdf')) $('queuePdf').onclick = () => reimbursementReport(id, paid, true);
  if ($('queuePay')) $('queuePay').onclick = () => reimbursementForm(id);
  $('modalBody').querySelectorAll('[data-purchase]').forEach(el => el.onclick = () => {const x=by(expenses,el.dataset.purchase,'expense_id');if(x)openExpense(x)});
  $('modalBody').querySelectorAll('[data-proof]').forEach(el => el.onclick = () => reimbursementProofForm(el.dataset.proof, id));
  showModal();
}
function validReimbursementProof(file) {
  return file && file.size > 0 && file.size <= 15728640 && ['image/jpeg','image/png','image/webp','application/pdf'].includes(file.type);
}
async function uploadReimbursementProof(id, file) {
  const form = new FormData(); form.append('file', file);
  return api('/attachment?kind=reimbursement&id=' + encodeURIComponent(id) + '&type=OUTRO', {method:'POST',body:form});
}
function reimbursementProofForm(paymentId, personId) {
  $('modalTitle').textContent = 'Anexar comprovante de pagamento';
  $('modalBody').innerHTML = '<div class="field"><label>Comprovante (PDF, JPG, PNG ou WebP, até 15 MB)</label><input id="paymentProof" type="file" accept="application/pdf,image/jpeg,image/png,image/webp"></div>';
  $('modalActions').innerHTML = '<button class="btn" id="proofBack">Voltar</button><button class="btn primary" id="proofSave">Salvar comprovante</button>';
  $('proofBack').onclick = () => openReimbursementPerson(personId, true);
  $('proofSave').onclick = async () => {
    const file = $('paymentProof').files[0];
    if (!validReimbursementProof(file)) return alert('Selecione um comprovante válido de até 15 MB.');
    $('proofSave').disabled = true;
    try {await uploadReimbursementProof(paymentId,file);await reload();openReimbursementPerson(personId,true)}
    catch(e){alert('O comprovante não foi salvo: '+e.message);if($('proofSave'))$('proofSave').disabled=false}
  };
}
function reimbursementForm(personId) {
  if (!B.permissions.reimburse) return;
  // Click handlers may pass a MouseEvent instead of a person.
  if (typeof personId === 'object') personId = '';
  const eligible = approvedReimbursementExpenses();
  const people = reimbursementGroups(eligible,'paid_by_user_id','pending_amount');
  const first = eligible.find(x=>String(x.paid_by_user_id)===String(personId));
  $('modalTitle').textContent = 'Marcar reembolso como pago';
  $('modalBody').innerHTML = `<div class="form"><div class="field"><label>Pessoa *</label><select id="rPerson">${people.map(g=>`<option value="${esc(g.id)}">${esc(user(g.id))}</option>`).join('')}</select></div><div class="field"><label>Empresa *</label><select id="rCompany"></select></div><div class="field"><label>Data do pagamento *</label><input id="rDate" type="datetime-local"></div><div class="field"><label>Forma de pagamento *</label><input id="rMethod" placeholder="Pix, transferência…"></div><div class="field"><label>Banco</label><input id="rBank"></div><div class="field"><label>Identificação da transação</label><input id="rTx"></div><div class="field full"><label>Compras pagas (ajuste para pagamento parcial)</label><div id="rItems"></div><b id="rTotal"></b></div><div class="field full"><label>Comprovante do pagamento * (até 15 MB)</label><input id="rProof" type="file" accept="application/pdf,image/jpeg,image/png,image/webp"></div><div class="field full"><label>Observações</label><textarea id="rNotes"></textarea></div><p class="field full payment-note" id="rState">O registro confirma um pagamento já realizado.</p></div>`;
  $('modalActions').innerHTML = '<button class="btn" id="paymentCancel">Cancelar</button><button class="btn good" id="saveReimbursement">Marcar como pago</button>';
  if(first)$('rPerson').value=String(personId);
  $('rDate').value = new Date(Date.now()-new Date().getTimezoneOffset()*60000).toISOString().slice(0,16);
  const total = () => {$('rTotal').textContent='Total selecionado: '+money([...$('rItems').querySelectorAll('[data-ri]:checked')].reduce((s,ch)=>s+Math.round(ExpenseInputFormat.parseMoneyInput($('rItems').querySelector(`[data-rv="${ch.dataset.ri}"]`).value)*100),0)/100)};
  const draw = () => {
    const rows=eligible.filter(x=>String(x.paid_by_user_id)===$('rPerson').value&&x.company_key===$('rCompany').value);
    $('rItems').innerHTML=rows.map(x=>`<label class="reimb-row"><input type="checkbox" data-ri="${esc(x.expense_id)}" checked><span>${esc(x.description)}<small>${dt(x.incurred_at)} · ${money(x.pending_amount)} pendente</small></span><input aria-label="Valor a pagar" data-rv="${esc(x.expense_id)}" data-max="${x.pending_amount}" type="text" inputmode="numeric" value="${ExpenseInputFormat.formatMoneyValue(x.pending_amount)}"></label>`).join('')||'<div class="empty">Sem despesas elegíveis.</div>';
    $('rItems').querySelectorAll('[data-rv]').forEach(el=>bindMoneyInput(el,total));$('rItems').onchange=total;total();
  };
  const companies = () => {
    const keys=[...new Set(eligible.filter(x=>String(x.paid_by_user_id)===$('rPerson').value).map(x=>x.company_key))];
    $('rCompany').innerHTML=keys.map(key=>`<option value="${esc(key)}">${esc(company(key))}</option>`).join('');
    if(keys.includes(currentCompany()))$('rCompany').value=currentCompany();draw();
  };
  $('rPerson').onchange=companies;$('rCompany').onchange=draw;companies();
  $('paymentCancel').onclick=hideModal;showModal();
  const key=crypto.randomUUID();let paymentId=null, payload=null;
  $('saveReimbursement').onclick=async()=>{
    const button=$('saveReimbursement'),file=$('rProof').files[0];
    if(!validReimbursementProof(file))return alert('Anexe um comprovante válido (PDF ou imagem, até 15 MB).');
    if(!payload){
      const items=[];
      for(const ch of $('rItems').querySelectorAll('[data-ri]:checked')){
        const input=$('rItems').querySelector(`[data-rv="${ch.dataset.ri}"]`),amount=ExpenseInputFormat.parseMoneyInput(input.value);
        if(!Number.isFinite(amount)||amount<=0||amount>Number(input.dataset.max))return alert('Confira os valores: não podem superar o saldo pendente.');
        items.push({expense_id:ch.dataset.ri,amount});
      }
      if(!items.length)return alert('Selecione ao menos uma compra.');
      const date=new Date($('rDate').value);
      if(!Number.isFinite(date.getTime())||!$('rMethod').value.trim())return alert('Informe a data e a forma do pagamento.');
      payload={company_key:$('rCompany').value,payee_user_id:$('rPerson').value,paid_at:date.toISOString(),payment_method:$('rMethod').value.trim(),bank_name:$('rBank').value,transaction_id:$('rTx').value,notes:$('rNotes').value,items,idempotency_key:key};
    }
    button.disabled=true;$('paymentCancel').disabled=true;
    $('modalBody').querySelectorAll('input,select,textarea').forEach(el=>{if(el.id!=='rProof')el.disabled=true});
    try{
      if(!paymentId){const result=await api('/reimbursements',{method:'POST',body:JSON.stringify(payload)});paymentId=result.reimbursement_id;if(!paymentId)throw Error('Pagamento sem identificação retornada pela API.');}
      await uploadReimbursementProof(paymentId,file);
    }catch(e){
      $('rState').textContent=paymentId?'Pagamento já registrado. Falha no envio do comprovante; tente anexá-lo novamente. O pagamento não será duplicado.':'Não foi possível confirmar o pagamento. Tente novamente com os mesmos dados.';
      button.textContent=paymentId?'Reenviar comprovante':'Tentar novamente';button.disabled=false;$('paymentCancel').disabled=false;alert(e.message);return;
    }
    hideModal();
    try{if(typeof focusRecordedReimbursement==='function')focusRecordedReimbursement(payload.paid_at);await reload();showView('paid');openReimbursementPerson(payload.payee_user_id,true);flash('Pagamento e comprovante registrados.')}catch(e){alert('Pagamento e comprovante salvos. Atualize a tela para consultar o histórico. '+e.message)}
  };
}
