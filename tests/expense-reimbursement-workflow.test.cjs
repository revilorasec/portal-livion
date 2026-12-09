const {test}=require('node:test');
const assert=require('node:assert/strict');
const {readFileSync}=require('node:fs');
const vm=require('node:vm');
const source=readFileSync('expense-reimbursement-workflow.js','utf8');
test('página carrega o fluxo antes da inicialização e atualiza aprovações ao recarregar',()=>{
  const html=readFileSync('despesas-reembolsos-v2.html','utf8'),main=readFileSync('despesas-reembolsos-v2.js','utf8');
  assert.ok(html.indexOf('expense-reimbursement-workflow.js')<html.indexOf('despesas-reembolsos-v2.js'));
  assert.match(html,/id="paidList"/);assert.match(html,/id="dashboardPaid"/);
  assert.match(main,/renderEvents\(\);renderApprovals\(\);renderReimbursements\(\)/);
});
function setup(){
  const elements=new Map();
  function element(id){
    if(elements.has(id))return elements.get(id);
    const el={id,value:'',disabled:false,files:[],dataset:{},children:[],classList:{add(){},remove(){}},
      querySelectorAll(selector){
        if(selector==='input,select,textarea')return [...elements.values()].filter(e=>/^(r|paymentProof)/.test(e.id));
        if(selector==='[data-ri]:checked')return this.children.filter(e=>e.dataset.ri&&e.checked);
        if(selector==='[data-rv]')return this.children.filter(e=>e.dataset.rv);
        return [];
      },querySelector(selector){return this.children.find(e=>selector===`[data-rv="${e.dataset.rv}"]`)}};
    Object.defineProperty(el,'innerHTML',{get(){return this.html||''},set(html){
      this.html=html;this.children=[];
      for(const m of html.matchAll(/<(input|select|textarea|button|div|b|p)\b([^>]*)>/g)){
        const attrs=m[2],child=element(/\bid="([^"]+)"/.exec(attrs)?.[1]||'anonymous'+elements.size);
        child.value=/\bvalue="([^"]*)"/.exec(attrs)?.[1]||'';
        child.checked=/\bchecked\b/.test(attrs);
        for(const a of attrs.matchAll(/data-([a-z]+)="([^"]*)"/g))child.dataset[a[1]]=a[2];
        this.children.push(child);
      }
      if(id==='rPerson'||id==='rCompany')this.value=/<option value="([^"]*)"/.exec(html)?.[1]||'';
    }});
    elements.set(id,el);return el;
  }
  const alerts=[],calls=[],books=[];
  const c=vm.createContext({console,Date,Map,Set,Number,String,Boolean,Intl,FormData,crypto,expenses:[],reimbursements:[],
    B:{permissions:{export:true,reimburse:true}},$:element,
    user:id=>({'1':'Ana','2':'Bruno'}[id]||id),company:key=>key,esc:v=>String(v??'').replace(/</g,'&lt;'),money:n=>Number(n).toFixed(2),dt:v=>String(v),
    labels:{},categoryLabel:()=>'',costCenterLabel:()=>'',projectLabel:()=>'',eventLabel:()=>'',paymentMethodLabel:()=>'',expenseBankAccountLabel:()=>'',expenseCardReportLabel:()=>'',
    by:(rows,id,key)=>rows.find(r=>String(r[key])===String(id)),expenseVisualClass:()=>'',expenseBadges:x=>x.status,
    currentCompany:()=>'',bindMoneyInput:()=>{},ExpenseInputFormat:{parseMoneyInput:Number,formatMoneyValue:String},
    showModal(){},hideModal(){},showView(id){calls.push(['view',id])},openExpense(){},flash(){},alert:m=>alerts.push(m),
    reload:async()=>{},api:async(path,opt)=>{calls.push([path,opt]);return {reimbursement_id:'payment-1'}},
    XLSX:{utils:{book_new:()=>({sheets:[]}),json_to_sheet:rows=>({rows}),book_append_sheet:(wb,sheet,name)=>wb.sheets.push({sheet,name})},writeFile:(wb,name)=>books.push({wb,name})},
    window:{open:()=>null}
  });
  vm.runInContext(source,c);return {c,element,alerts,calls,books};
}
const expense=(id,person,status,pending,extra={})=>({expense_id:id,paid_by_user_id:person,company_key:'LIVION',reimbursable:true,status,pending_amount:pending,requested_amount:100,approved_amount:100,description:'Compra '+id,modification_state:'NONE',...extra});
test('fila aprovada inclui saldo parcial e exclui rascunhos, recusas, pagos e edições em curso',()=>{
  const {c}=setup();c.expenses=[expense('a',1,'APROVADA',100),expense('b',1,'PARCIALMENTE_REEMBOLSADA',40),expense('c',2,'AGUARDANDO_REEMBOLSO',20),expense('d',2,'REEMBOLSADA',0),expense('e',1,'ENVIADA_PARA_APROVACAO',100),expense('f',1,'APROVADA',100,{reimbursable:false}),expense('g',1,'APROVADA',100,{modification_state:'EDIT_GRANTED'})];
  assert.deepEqual(Array.from(c.approvedReimbursementExpenses(),x=>x.expense_id),['a','b','c']);
  const groups=c.reimbursementGroups(c.approvedReimbursementExpenses(),'paid_by_user_id','pending_amount');
  assert.equal(groups.length,2);assert.equal(groups[0].total,14000);
});
test('aprovação move a compra da análise para a fila da pessoa após atualização',()=>{
  const {c,element}=setup();const x=expense('a',1,'ENVIADA_PARA_APROVACAO',100);c.expenses=[x];
  c.renderApprovals();c.renderReimbursements();assert.match(element('approvalList').innerHTML,/Ana/);assert.doesNotMatch(element('reimbList').innerHTML,/Ana/);
  x.status='AGUARDANDO_REEMBOLSO';c.renderApprovals();c.renderReimbursements();
  assert.doesNotMatch(element('approvalList').innerHTML,/Ana/);assert.match(element('reimbList').innerHTML,/Ana/);
});
test('histórico separa pessoas e mostra valor de cada compra, data e comprovante',()=>{
  const {c,element}=setup();c.expenses=[expense('a',1,'REEMBOLSADA',0)];c.reimbursements=[{reimbursement_id:'p',company_key:'LIVION',payee_user_id:1,paid_at:'2026-12-08',payment_amount:100,items:[{expense_id:'a',amount:100}],attachments:[{url:'https://example.test/proof',original_name:'pix.pdf'}]}];
  c.renderReimbursements();assert.match(element('paidList').innerHTML,/Ana/);c.openReimbursementPerson('1',true);
  assert.match(element('modalBody').innerHTML,/2026-12-08/);assert.match(element('modalBody').innerHTML,/Compra a/);assert.match(element('modalBody').innerHTML,/pix.pdf/);
});
test('XLSX contém somente a pessoa escolhida, compras e resumo numérico',()=>{
  const {c,books}=setup();c.expenses=[expense('a',1,'APROVADA',75),expense('b',2,'APROVADA',25)];c.reimbursementReport('1',false);
  assert.match(books[0].name,/Ana.xlsx$/);assert.equal(books[0].wb.sheets[0].sheet.rows.length,1);assert.equal(books[0].wb.sheets[0].sheet.rows[0].Pendente,75);assert.equal(books[0].wb.sheets[1].sheet.rows[0]['Total (R$)'],75);
});
test('relatório PDF abre impressão com dados da pessoa e escapa conteúdo',()=>{
  const {c}=setup();let html='',printed=false;c.expenses=[expense('a',1,'APROVADA',100,{description:'<script>compra</script>'})];
  c.window.open=()=>({document:{write:s=>html=s,close(){}},focus(){},print(){printed=true}});
  c.reimbursementReport('1',false,true);assert.ok(printed);assert.match(html,/Ana/);assert.match(html,/&lt;script>/);assert.doesNotMatch(html,/<script>/);
});
test('marcar pago exige comprovante e não chama a API sem arquivo',async()=>{
  const {c,element,calls,alerts}=setup();c.expenses=[expense('a',1,'APROVADA',100)];c.reimbursementForm('1');await element('saveReimbursement').onclick();
  assert.equal(calls.length,0);assert.match(alerts[0],/comprovante/);
});
test('falha de upload permite reenviar comprovante sem registrar pagamento duas vezes',async()=>{
  const {c,element,calls}=setup();c.expenses=[expense('a',1,'APROVADA',100)];c.reimbursementForm('1');
  element('rProof').files=[new Blob(['proof'],{type:'application/pdf'})];element('rMethod').value='Pix';
  let fail=true;c.api=async(path,opt)=>{calls.push([path,opt]);if(path.startsWith('/attachment')&&fail){fail=false;throw Error('Falha de rede')}return {reimbursement_id:'payment-1'}};
  await element('saveReimbursement').onclick();assert.match(element('rState').textContent,/já registrado/);
  await element('saveReimbursement').onclick();
  assert.equal(calls.filter(([path])=>path==='/reimbursements').length,1);assert.equal(calls.filter(([path])=>path.startsWith('/attachment')).length,2);assert.ok(calls.some(([path,id])=>path==='view'&&id==='paid'));
});
test('pagamento parcial rejeita valor acima do saldo e aceita valor menor',async()=>{
  const {c,element,calls,alerts}=setup();c.expenses=[expense('a',1,'PARCIALMENTE_REEMBOLSADA',40)];c.reimbursementForm('1');
  element('rProof').files=[new Blob(['proof'],{type:'application/pdf'})];element('rMethod').value='Pix';
  const input=element('rItems').children.find(el=>el.dataset.rv);input.value='41';await element('saveReimbursement').onclick();assert.equal(calls.length,0);assert.match(alerts[0],/saldo pendente/);
  input.value='20';await element('saveReimbursement').onclick();const payment=calls.find(([path])=>path==='/reimbursements');assert.equal(JSON.parse(payment[1].body).items[0].amount,20);
});
