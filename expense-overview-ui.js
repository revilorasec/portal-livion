let expenseDirectory=[],selectedExpensePerson=null,expensePersonSort={key:'incurred_at',direction:-1};
function expensePeriod(){return {from:$('periodFrom').value,to:$('periodTo').value}}
function expensePeriodValid(){const p=expensePeriod();return !!p.from&&!!p.to&&p.from<=p.to}
function overviewRows(person){return ExpenseOverview.scope(expenses,B.user,expensePeriod(),person)}
function overviewPayments(person){return ExpenseOverview.paymentsInPeriod(reimbursements,B.user,expensePeriod(),person)}
function guardExpensePerson(id){
  if(!B||!ExpenseOverview.canRead(B.user,id)){flash('Acesso restrito ao titular e ao administrador.');return false}return true;
}
let directoryScroll=0;
function filterExpenseDirectory(){
 const normalize=s=>s.normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase().trim();
 const query=normalize($('directorySearch').value);
 const cards=$('peopleGrid').querySelectorAll('.person-card');
 let count=0;
 for(const card of cards){
   const match=normalize(card.querySelector('.person-title').textContent).includes(query);
   card.classList.toggle('hidden',!match);if(match)count++;
 }
 $('directoryEmpty').classList.toggle('hidden',!cards.length||!!count);
}
function initializeExpenseOverview(){
 $('directorySearch').oninput=filterExpenseDirectory;
 let appliedPeriod;
 $('periodControls').ontoggle=()=>{
   if(!$('periodControls').open&&appliedPeriod){
     $('periodFrom').value=appliedPeriod.from;$('periodTo').value=appliedPeriod.to;$('periodError').textContent='';
   }
 };
 function labelPeriod(){
   appliedPeriod=expensePeriod();
   const date=d=>d.split('-').reverse().join('/');
   $('periodLabel').textContent=date(appliedPeriod.from)+' – '+date(appliedPeriod.to);
   $('periodControls').open=false;
 }
  const period=ExpenseOverview.currentMonth();$('periodFrom').value=period.from;$('periodTo').value=period.to;labelPeriod();
  const apply=()=>{
    $('periodError').textContent=expensePeriodValid()?'':'Informe um período válido, com início anterior ou igual ao fim.';
    if(!expensePeriodValid())return;
    labelPeriod();renderExpenseDashboard();if($('people').classList.contains('active'))renderExpensePeople();renderApprovals();renderReimbursements();
  };
  $('applyPeriod').onclick=apply;$('currentMonth').onclick=()=>{const p=ExpenseOverview.currentMonth();$('periodFrom').value=p.from;$('periodTo').value=p.to;apply()};
  $('allHistory').onclick=()=>{
    const days=[...expenses.map(x=>ExpenseOverview.day(x.incurred_at)),...reimbursements.map(r=>ExpenseOverview.day(r.paid_at)),ExpenseOverview.day(new Date())].filter(Boolean).sort();
    $('periodFrom').value=days[0];$('periodTo').value=days.at(-1);apply();
  };
  for(const id of ['personKind','personApproval','personPayment'])$(id).onchange=renderExpensePersonDetail;
  $('personSearch').oninput=renderExpensePersonDetail;
  $('clearPersonFilters').onclick=()=>{
    $('personKind').value='all';
    $('personSearch').value=$('personApproval').value=$('personPayment').value='';
    renderExpensePersonDetail();
    $('personSearch').focus();
  };
  $('peopleBack').onclick=()=>{selectedExpensePerson=null;history.replaceState(null,'',location.pathname+location.search);renderExpensePeople();window.scrollTo(0,directoryScroll)};
  $('personXlsx').onclick=()=>exportExpensePerson(false);$('personPdf').onclick=()=>exportExpensePerson(true);
  $('dashboardPeople').onclick=()=>showView('people');
  $('dashboardApprove').onclick=()=>showView('approvals');$('dashboardReimburse').onclick=()=>showView('reimbursements');$('dashboardPaid').onclick=()=>showView('paid');
  $('catalogEvents').onclick=()=>showView('events');$('catalogAgenda').onclick=()=>showView('agenda');$('catalogAudit').onclick=()=>showView('audit');
  $('personNew').onclick=()=>{clearForm();showView('new')};
  window.addEventListener('hashchange',()=>{if(!B)return;if(!location.hash&&selectedExpensePerson!==null){selectedExpensePerson=null;renderExpensePeople();window.scrollTo(0,directoryScroll)}else routeExpensePerson()});
}
function routeExpensePerson(){
  const id=new URLSearchParams(location.hash.slice(1)).get('pessoa');
  if(id){if(!guardExpensePerson(id)){selectedExpensePerson=null;history.replaceState(null,'',location.pathname+location.search);showView('people');return}selectedExpensePerson=String(id);showView('people')}
}
function focusRecordedReimbursement(paidAt){
  if(ExpenseOverview.inPeriod(paidAt,expensePeriod()))return;
  const period=ExpenseOverview.currentMonth(new Date(paidAt));$('periodFrom').value=period.from;$('periodTo').value=period.to;$('applyPeriod').click();
}
function expenseMetricHTML(title,metric,note){return `<small>${esc(title)}</small><div class="n">${money(metric.amount)}</div><span class="metric-count">${metric.count} lançamento(s)${note?' · '+esc(note):''}</span>`}
function renderExpenseDashboard(){
  if(!B||!expensePeriodValid())return;
  const s=ExpenseOverview.summary(expenses,reimbursements,B.user,expensePeriod());
  $('metricTotal').innerHTML=expenseMetricHTML('Despesas lançadas',s.total);
  $('metricReimbursable').innerHTML=expenseMetricHTML('Despesas reembolsáveis',s.reimbursable);
  $('metricApproval').innerHTML=expenseMetricHTML('Pendentes de aprovação',s.pending);
  $('metricAwaiting').innerHTML=expenseMetricHTML('Aprovados · aguardando pagamento',s.awaiting);
  $('metricPaid').innerHTML=expenseMetricHTML('Reembolsos pagos',s.paid,s.paid.payments+' pagamento(s)');
  $('dashboardScope').textContent=ExpenseOverview.admin(B.user)?'Todas as pessoas · empresas autorizadas':'Somente suas despesas e seus reembolsos';
  $('dashboardApprove').classList.toggle('hidden',!B.permissions.approve);$('dashboardReimburse').classList.toggle('hidden',!B.permissions.reimburse);
  $('personNew').disabled=!B.permissions.create;$('personXlsx').disabled=$('personPdf').disabled=!B.permissions.export;
  $('catalogAudit').classList.toggle('hidden',!B.permissions.admin);
  const rows=overviewRows().filter(ExpenseOverview.launched).sort((a,b)=>String(b.incurred_at).localeCompare(String(a.incurred_at))).slice(0,5);
  $('recentExpenses').innerHTML=rows.map(x=>`<button class="rowcard person-queue" data-overview-expense="${esc(x.expense_id)}"><span><b>${esc(x.description)}</b><br><small>${esc(user(x.paid_by_user_id))} · ${ExpenseOverview.day(x.incurred_at).split('-').reverse().join('/')} · ${x.reimbursable===false?'Não reembolsável':'Reembolsável'}</small></span><b>${money(x.requested_amount)}</b></button>`).join('')||'<div class="empty">Nenhum lançamento neste período.</div>';
  $('recentExpenses').querySelectorAll('[data-overview-expense]').forEach(el=>el.onclick=()=>openExpense(by(expenses,el.dataset.overviewExpense,'expense_id')));
  const pending=overviewRows().filter(x=>x.reimbursable!==false&&['pending','approved'].includes(ExpenseOverview.approval(x).key)&&ExpenseOverview.payment(x).key!=='reimbursed');
  $('upcomingAgenda').innerHTML=pending.slice(0,5).map(x=>`<div class="rowcard"><div><b>${esc(user(x.paid_by_user_id))}</b><br><small>${esc(x.description)} · ${ExpenseOverview.approval(x).key==='pending'?esc(ExpenseOverview.approval(x).label):'Aguardando pagamento'}</small></div><b>${money(ExpenseOverview.approval(x).key==='pending'?x.requested_amount:x.pending_amount)}</b></div>`).join('')||'<div class="empty">Nenhuma pendência nas compras do período.</div>';
  $('ledgerLimitNote').classList.toggle('hidden',expenses.length<5000&&reimbursements.length<2000);
}
function renderExpensePeople(){
  if(!B||!expensePeriodValid())return;
  for(const person of expenseDirectory)if(!B.users.some(u=>String(u.id)===String(person.id)))B.users.push({id:person.id,name:person.name});
  const people=new Map(expenseDirectory.map(p=>[String(p.id),{id:p.id,name:p.name}]));
  // The server directory exposes only names. Own card is always present.
  if(!ExpenseOverview.admin(B.user))people.set(String(B.user.id),{id:B.user.id,name:B.user.name||B.user.email});
  const sorted=[...people.values()].sort((a,b)=>(String(b.id)===String(B.user.id)?1:0)-(String(a.id)===String(B.user.id)?1:0)||String(a.name).localeCompare(String(b.name),'pt-BR'));
  $('peopleGrid').innerHTML=sorted.map(p=>{
    const own=String(p.id)===String(B.user.id),allowed=ExpenseOverview.canRead(B.user,p.id);
    if(!allowed)return `<button class="person-card locked" type="button" disabled aria-label="${esc(p.name)} · acesso restrito"><span class="person-title"><span aria-hidden="true">▣</span>${esc(p.name)}</span></button>`;
    const s=ExpenseOverview.summary(expenses,reimbursements,B.user,expensePeriod(),p.id);
    return `<button class="person-card ${own?'is-own':''} ${String(selectedExpensePerson)===String(p.id)?'is-active':''}" data-open-person="${esc(p.id)}"><span class="person-title"><span class="person-initial" aria-hidden="true">${esc(String(p.name).slice(0,1))}</span>${esc(p.name)}${own?' <small>Você</small>':''}</span><span class="person-values"><span><small>Despesas do período</small><strong>${money(s.total.amount)}</strong></span><small>${s.total.count?s.total.count+' lançamento(s)':'Sem despesas no período'}</small></span></button>`;
  }).join('')||'<div class="empty">Nenhuma pessoa com despesa reembolsável ou compra não reembolsável registrada.</div>';
  filterExpenseDirectory();
  $('peopleGrid').querySelectorAll('[data-open-person]').forEach(el=>el.onclick=()=>{
    if(!guardExpensePerson(el.dataset.openPerson))return;directoryScroll=window.scrollY;selectedExpensePerson=el.dataset.openPerson;
    history.pushState({person:true},'',location.pathname+location.search+'#pessoa='+encodeURIComponent(selectedExpensePerson));renderExpensePeople();window.scrollTo(0,0);
  });
  const selected=selectedExpensePerson!==null&&guardExpensePerson(selectedExpensePerson);
  $('peopleDirectory').classList.toggle('hidden',!!selected);$('personPanel').classList.toggle('hidden',!selected);
  if(selected)renderExpensePersonDetail();
}
function selectedPersonRows(){
  if(selectedExpensePerson===null||!guardExpensePerson(selectedExpensePerson))return [];
  const rows=ExpenseOverview.filter(overviewRows(selectedExpensePerson),$('personKind').value,$('personApproval').value,$('personPayment').value,$('personSearch').value,cards);
  return rows.sort((a,b)=>{
    const key=expensePersonSort.key,x=a[key],y=b[key];
    return (['requested_amount','pending_amount'].includes(key)?Number(x||0)-Number(y||0):String(x||'').localeCompare(String(y||''),'pt-BR',{numeric:true}))*expensePersonSort.direction;
  });
}
function renderExpensePersonDetail(){
  if(selectedExpensePerson===null||!B||!guardExpensePerson(selectedExpensePerson)||!expensePeriodValid())return;
  const id=selectedExpensePerson,s=ExpenseOverview.summary(expenses,reimbursements,B.user,expensePeriod(),id),rows=selectedPersonRows();
  $('personTitle').textContent=user(id);$('personSummary').textContent=`${s.total.count} lançamento(s) · Total ${money(s.total.amount)} · Reembolsáveis ${money(s.reimbursable.amount)} · Saldo aprovado ${money(s.awaiting.amount)}`;
  $('personResult').textContent=`${rows.length} registro(s) no filtro · Rascunhos e cancelados são consultáveis, mas não entram nos totais.`;
  $('personTableBody').innerHTML=rows.map(x=>{
    const ap=ExpenseOverview.approval(x),pay=ExpenseOverview.payment(x,cards);
    return `<tr data-person-expense="${esc(x.expense_id)}" tabindex="0"><td>${esc(ExpenseOverview.day(x.incurred_at).split('-').reverse().join('/'))}</td><td><b>${esc(x.description)}</b><small>${esc(x.vendor_name||'Fornecedor não informado')}</small></td><td>${x.reimbursable===false?'Não reembolsável':'Reembolsável'}<small>${x.expense_type==='EVENTO'?'Evento':'Dia a dia'}</small></td><td><span class="badge ${ap.key==='approved'?'green':ap.key==='pending'?'amber':ap.key==='rejected'?'red':''}">${esc(ap.label)}</span></td><td><span class="badge ${pay.paid?'green':''}">${esc(pay.label)}</span>${pay.limited?'<small>Baixa bancária/fatura não confirmada</small>':''}</td><td class="num">${money(x.requested_amount)}</td><td class="num">${x.reimbursable===false?'—':money(x.pending_amount)}</td></tr>`;
  }).join('')||'<tr><td colspan="7" class="empty">Nenhuma despesa neste filtro.</td></tr>';
  $('personTableBody').querySelectorAll('[data-person-expense]').forEach(el=>{el.onclick=()=>openExpense(by(expenses,el.dataset.personExpense,'expense_id'));el.onkeydown=e=>{if(e.key==='Enter'||e.key===' '){e.preventDefault();el.click()}}});
  document.querySelectorAll('[data-person-sort]').forEach(el=>{el.setAttribute('aria-pressed',String(el.dataset.personSort===expensePersonSort.key));el.onclick=()=>{expensePersonSort={key:el.dataset.personSort,direction:el.dataset.personSort===expensePersonSort.key?-expensePersonSort.direction:1};renderExpensePersonDetail()}});
  const pending=overviewRows(id).filter(x=>ExpenseOverview.approval(x).key==='pending'||['EDIT_REQUESTED','DELETE_REQUESTED'].includes(x.modification_state));
  $('personApprove').classList.toggle('hidden',!B.permissions.approve||!pending.length);$('personApprove').onclick=()=>openPersonApproval(id);
  const payable=approvedReimbursementExpenses().filter(x=>String(x.paid_by_user_id)===String(id));
  $('personPay').classList.toggle('hidden',!B.permissions.reimburse||!payable.length);$('personPay').onclick=()=>reimbursementForm(id);
  $('personApproved').classList.toggle('hidden',!payable.length);$('personApproved').onclick=()=>openReimbursementPerson(id);
  const paid=overviewPayments(id);$('personPaidTotal').textContent=`Reembolsos pagos no período: ${money(s.paid.amount)} · ${paid.length} pagamento(s), pela data efetiva do pagamento.`;
  $('personPaid').classList.toggle('hidden',!paid.length);$('personPaid').onclick=()=>openReimbursementPerson(id,true);
}
function openPersonApproval(id){
  if(!guardExpensePerson(id))return;
  const rows=overviewRows(id).filter(x=>['ENVIADA_PARA_APROVACAO','EM_ANALISE'].includes(x.status)||['EDIT_REQUESTED','DELETE_REQUESTED'].includes(x.modification_state));
  $('modalTitle').textContent='Aprovações · '+user(id);
  $('modalBody').innerHTML=rows.map(x=>`<button class="rowcard person-queue" data-person-review="${esc(x.expense_id)}"><span>${esc(x.description)}<br><small>${expenseBadges(x)}</small></span><b>${money(x.requested_amount)}</b></button>`).join('')||'<div class="empty">Sem aprovações disponíveis. Ajustes solicitados aguardam correção pelo titular.</div>';
  $('modalActions').innerHTML='<button class="btn" id="personReviewClose">Fechar</button>';$('personReviewClose').onclick=hideModal;
  $('modalBody').querySelectorAll('[data-person-review]').forEach(el=>el.onclick=()=>openExpense(by(expenses,el.dataset.personReview,'expense_id')));showModal();
}
function exportExpensePerson(pdf){
  if(!B.permissions.export||selectedExpensePerson===null||!guardExpensePerson(selectedExpensePerson))return;
  const rows=selectedPersonRows().map(x=>({...reimbursementPurchaseRows([x])[0],Tipo:x.reimbursable===false?'Não reembolsável':'Reembolsável',Aprovação:ExpenseOverview.approval(x).label,Pagamento:ExpenseOverview.payment(x,cards).label}));
  const paid=reimbursementPaidRows(overviewPayments(selectedExpensePerson));
  const title='Despesas · '+user(selectedExpensePerson),p=expensePeriod();
  if(!pdf){const wb=XLSX.utils.book_new();XLSX.utils.book_append_sheet(wb,XLSX.utils.json_to_sheet(rows),'Despesas do período');XLSX.utils.book_append_sheet(wb,XLSX.utils.json_to_sheet(paid),'Pagamentos do período');XLSX.utils.book_append_sheet(wb,XLSX.utils.json_to_sheet([{Pessoa:user(selectedExpensePerson),Início:p.from,Fim:p.to,'Critério despesas':'Data da compra','Critério pagamentos':'Data efetiva do pagamento','Observação':'Rascunhos e cancelados fora dos totais. Pagamento da fatura e baixa bancária não confirmados pelo histórico.'}]),'Critérios');XLSX.writeFile(wb,`Despesas_${String(user(selectedExpensePerson)).replace(/[^\p{L}\p{N} _-]/gu,'_')}_${p.from}_${p.to}.xlsx`);return}
  const win=window.open('','_blank');if(!win)return alert('Permita a janela do relatório para salvar o PDF.');win.opener=null;
  win.document.write(`<!doctype html><html lang="pt-BR"><meta charset="utf-8"><title>${esc(title)}</title><style>body{font:12px Arial;color:#243747;margin:24px}h1{font-size:22px}article{border-bottom:1px solid #ddd;padding:10px 0;break-inside:avoid}p{margin:4px 0}@page{size:A4;margin:15mm}</style><h1>${esc(title)}</h1><p>Período: ${esc(p.from)} a ${esc(p.to)}. Despesas pela data da compra; reembolsos pela data efetiva do pagamento.</p><p>Rascunhos e cancelados fora dos totais. Baixa bancária e pagamento da fatura não confirmados pelo histórico.</p><h2>Despesas no filtro</h2>${rows.map(row=>`<article>${Object.entries(row).map(([k,v])=>`<p><b>${esc(k)}:</b> ${esc(typeof v==='number'?money(v):v)}</p>`).join('')}</article>`).join('')}<h2>Reembolsos pagos no período</h2>${paid.map(row=>`<article>${Object.entries(row).map(([k,v])=>`<p><b>${esc(k)}:</b> ${esc(typeof v==='number'?money(v):v)}</p>`).join('')}</article>`).join('')}</html>`);win.document.close();win.focus();win.print();
}
/* The Excel dependency is only needed for an authorized export. Keep PDF and
   spreadsheet-free workflows available even when the CDN is unreachable. */
let expenseExcelLoading;
function loadExpenseExcel(){
 if(!expenseExcelLoading){
   expenseExcelLoading=new Promise((resolve,reject)=>{
     const script=document.createElement('script');
     const timer=setTimeout(()=>{script.remove();reject()},15000);
     script.src='https://cdn.jsdelivr.net/npm/xlsx@0.18.5/dist/xlsx.full.min.js';
     script.onload=()=>{clearTimeout(timer);if(window.XLSX)resolve();else reject()};
     script.onerror=()=>{clearTimeout(timer);reject()};
     document.head.appendChild(script);
   }).finally(()=>{expenseExcelLoading=null});
 }
 return expenseExcelLoading;
}
document.addEventListener('click',async event=>{
 const button=event.target.closest('#personXlsx,#exportExpenses,#queueXlsx');
 if(!button||window.XLSX||button.disabled||!B?.permissions.export)return;
 event.preventDefault();event.stopImmediatePropagation();
 const label=button.textContent,person=selectedExpensePerson;
 button.disabled=true;button.textContent='Carregando Excel…';
 try{await loadExpenseExcel()}catch{flash('Excel indisponível. Confira a conexão e tente novamente.');return}
 finally{button.disabled=false;button.textContent=label}
 if(button.isConnected&&button.getClientRects().length&&person===selectedExpensePerson&&B.permissions.export)button.click();
},true);
