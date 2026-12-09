const {test}=require('node:test'),assert=require('node:assert/strict');
const O=require('../expense-overview.js');
const period={from:'2026-12-01',to:'2026-12-31'},admin={id:1,administrator:true},member={id:1,administrator:false,profile:'SOCIO'};
const row=(id,person,status,amount,reimbursable=true,extra={})=>({expense_id:id,paid_by_user_id:person,status,requested_amount:amount,reimbursable,incurred_at:'2026-12-08T12:00:00Z',...extra});
const rows=[row('a',2,'AGUARDANDO_REEMBOLSO',23.7,true,{approved_amount:23.7,pending_amount:23.7}),row('b',1,'REGISTRADA',100,false),row('c',1,'ENVIADA_PARA_APROVACAO',50),row('d',1,'REEMBOLSADA',70,true,{incurred_at:'2026-11-01T12:00:00Z',reimbursed_amount:70,pending_amount:0}),row('e',1,'RECUSADA',30),row('f',1,'RASCUNHO',10),row('g',1,'CANCELADA',20),row('h',1,'PARCIALMENTE_REEMBOLSADA',100,true,{approved_amount:100,reimbursed_amount:60,pending_amount:40})];
const payments=[{reimbursement_id:'p1',payee_user_id:1,paid_at:'2026-12-08T12:00:00Z',payment_amount:70,items:[{expense_id:'d',amount:70}]},{reimbursement_id:'p2',payee_user_id:1,paid_at:'2026-12-08T12:00:00Z',payment_amount:60,items:[{expense_id:'h',amount:60}]}];
test('soma dos dois tipos sem duplicar compras ou pagamentos e sem rascunhos/cancelados',()=>{
 const s=O.summary([...rows,rows[1]],[...payments,payments[0]],admin,period);
 assert.deepEqual(s.total,{amount:303.7,count:5});assert.deepEqual(s.reimbursable,{amount:203.7,count:4});
 assert.deepEqual(s.pending,{amount:50,count:1});assert.deepEqual(s.awaiting,{amount:63.7,count:2});assert.deepEqual(s.paid,{amount:130,count:2,payments:2});
});
test('usuário comum recebe somente os próprios totais e bloqueia pessoa alheia',()=>{
 const s=O.summary(rows,payments,member,period);assert.equal(s.total.amount,280);assert.equal(s.awaiting.amount,40);
 assert.throws(()=>O.scope(rows,member,period,2),/FORBIDDEN_PERSON/);assert.throws(()=>O.paymentsInPeriod(payments,member,period,2),/FORBIDDEN_PERSON/);
 assert.equal(O.scope(rows,member,period).some(x=>x.paid_by_user_id===2),false);
});
test('mês e limites de período usam Brasília, incluindo fronteira UTC e ano bissexto',()=>{
 assert.deepEqual(O.currentMonth(new Date('2026-12-01T01:00:00Z')),{from:'2026-11-01',to:'2026-11-30'});
 assert.deepEqual(O.currentMonth(new Date('2024-02-15T12:00:00Z')),{from:'2024-02-01',to:'2024-02-29'});
 assert.equal(O.inPeriod('2027-01-01T02:59:59Z',period),true);assert.equal(O.inPeriod('2027-01-01T03:00:00Z',period),false);
});
test('pago usa a data efetiva, mesmo com compra fora do mês; aprovado não é pago',()=>{
 assert.equal(O.scope(rows,admin,period).some(x=>x.expense_id==='d'),false);
 assert.equal(O.summary(rows,payments,admin,period).paid.amount,130);
 assert.equal(O.approval(rows[0]).key,'approved');assert.equal(O.payment(rows[0]).paid,false);
 assert.equal(O.payment(rows[7]).key,'partial');assert.equal(O.payment(rows[7]).paid,true);
});
test('tipo, aprovação e pagamento são dimensões independentes com limitações explícitas',()=>{
 assert.equal(O.approval(rows[1]).key,'not_required');assert.equal(O.payment(rows[1]).limited,true);
 assert.equal(O.payment({...rows[1],card_id:'corp'},[{card_id:'corp',card_type:'EMPRESA'}]).key,'company');
 assert.equal(O.filter(rows,'paid').length,3);assert.equal(O.filter(rows,'nonreimbursable').length,1);
 assert.equal(O.filter(rows,'reimbursable','rejected').length,1);assert.equal(O.filter(rows,'all','approved','awaiting').length,1);
});
module.exports={rows,payments,period};
