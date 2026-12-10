/* Pure reporting rules shared by the module UI and its regression checks. */
(function(root){
  'use strict';
  const approvedStates=new Set(['APROVADA','AGUARDANDO_REEMBOLSO','PARCIALMENTE_REEMBOLSADA','REEMBOLSADA']);
  const pendingStates=new Set(['ENVIADA_PARA_APROVACAO','EM_ANALISE','AJUSTE_SOLICITADO']);
  const cents=v=>Math.round(Number(v||0)*100);
  const admin=actor=>actor?.administrator===true||actor?.profile==='ADMINISTRADOR';
  const canRead=(actor,id)=>admin(actor)||String(actor?.id)===String(id);
  function day(value){
    if(!value)return '';
    if(/^\d{4}-\d{2}-\d{2}$/.test(value))return value;
    const date=new Date(value);return Number.isNaN(date.getTime())?'':new Intl.DateTimeFormat('sv-SE',{timeZone:'America/Sao_Paulo'}).format(date);
  }
  function currentMonth(now=new Date()){
    const today=day(now),[year,month]=today.split('-').map(Number);
    return {from:`${year}-${String(month).padStart(2,'0')}-01`,to:`${year}-${String(month).padStart(2,'0')}-${new Date(Date.UTC(year,month,0)).getUTCDate()}`};
  }
  const inPeriod=(value,period)=>{const d=day(value);return !!d&&(!period.from||d>=period.from)&&(!period.to||d<=period.to)};
  const launched=x=>!['RASCUNHO','CANCELADA'].includes(x.status);
  const unique=rows=>[...new Map(rows.map(x=>[x.expense_id,x])).values()];
  function approval(x){
    if(x.reimbursable===false)return {key:'not_required',label:'Não requer aprovação'};
    if(x.status==='RECUSADA')return {key:'rejected',label:'Reprovada'};
    if(approvedStates.has(x.status))return {key:'approved',label:'Aprovada'};
    if(pendingStates.has(x.status))return {key:'pending',label:x.status==='AJUSTE_SOLICITADO'?'Ajuste solicitado':'Pendente de aprovação'};
    return {key:'other',label:x.status==='RASCUNHO'?'Rascunho':'Cancelada'};
  }
  function payment(x,cards=[]){
    if(x.reimbursable===false){
      if(!['REGISTRADA',...approvedStates].includes(x.status))return {key:'unrecorded',label:'Não confirmado',paid:false};
      const corporate=cards.some(c=>String(c.card_id)===String(x.card_id)&&c.card_type==='EMPRESA')||!!x.bank_account_id;
      return {key:corporate?'company':'nonreimbursable',label:corporate?'Compra da empresa':'Paga no lançamento',paid:true,limited:true};
    }
    if(cents(x.reimbursed_amount)>0)return {key:cents(x.pending_amount)>0?'partial':'reimbursed',label:cents(x.pending_amount)>0?'Reembolso parcial':'Reembolso pago',paid:true};
    if(approvedStates.has(x.status)&&cents(x.pending_amount)>0)return {key:'awaiting',label:'Aguardando pagamento',paid:false};
    return {key:'unpaid',label:'Sem reembolso',paid:false};
  }
  function scope(rows,actor,period,person){
    if(person!=null&&!canRead(actor,person))throw Error('FORBIDDEN_PERSON');
    return unique(rows).filter(x=>canRead(actor,x.paid_by_user_id)&&(person==null||String(x.paid_by_user_id)===String(person))&&inPeriod(x.incurred_at,period));
  }
  function paymentsInPeriod(rows,actor,period,person){
    if(person!=null&&!canRead(actor,person))throw Error('FORBIDDEN_PERSON');
    return [...new Map(rows.map(r=>[r.reimbursement_id,r])).values()].filter(r=>canRead(actor,r.payee_user_id)&&(person==null||String(r.payee_user_id)===String(person))&&inPeriod(r.paid_at,period));
  }
  function summary(rows,payments,actor,period,person){
    const visible=scope(rows,actor,period,person).filter(launched),paid=paymentsInPeriod(payments,actor,period,person);
    const metric=xs=>({amount:xs.reduce((sum,x)=>sum+cents(x.requested_amount),0)/100,count:xs.length});
    const reimbursable=visible.filter(x=>x.reimbursable!==false),awaiting=reimbursable.filter(x=>approval(x).key==='approved'&&cents(x.pending_amount)>0);
    return {total:metric(visible),reimbursable:metric(reimbursable),pending:metric(reimbursable.filter(x=>approval(x).key==='pending')),
      awaiting:{amount:awaiting.reduce((sum,x)=>sum+cents(x.pending_amount),0)/100,count:awaiting.length},
      paid:{amount:paid.reduce((sum,r)=>sum+cents(r.payment_amount),0)/100,count:new Set(paid.flatMap(r=>(r.items||[]).map(i=>i.expense_id))).size,payments:paid.length}};
  }
  function filter(rows,kind='all',approvalKey='',paymentKey='',search='',cards=[]){
    const q=search.toLocaleLowerCase('pt-BR');
    return rows.filter(x=>(kind==='all'||(kind==='reimbursable'?x.reimbursable!==false:kind==='nonreimbursable'?x.reimbursable===false:payment(x,cards).paid))&&
      (!approvalKey||approval(x).key===approvalKey)&&(!paymentKey||payment(x,cards).key===paymentKey)&&
      (!q||[x.description,x.vendor_name,x.vendor_document].some(v=>String(v||'').toLocaleLowerCase('pt-BR').includes(q))));
  }
  const api={admin,canRead,cents,day,currentMonth,inPeriod,launched,approval,payment,scope,paymentsInPeriod,summary,filter};
  if(typeof module!=='undefined'&&module.exports)module.exports=api;else root.ExpenseOverview=api;
})(typeof globalThis==='undefined'?this:globalThis);
