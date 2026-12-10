const {test}=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm');
const {stripTypeScriptTypes}=require('node:module');
const users=[{id:1,name:'Ana',email:'ana@example.test',microsoft_id:'ms-1',active:true,user_type:'INTERNO',profile:'SOCIO',apps:['despesas-reembolsos'],companies:['LIVION'],actions:['despesas.criar','despesas.aprovar','despesas.reembolsar','despesas.administrar','despesas.exportar','despesas.visualizar']},{id:2,name:'Bruno',email:'bruno@example.test',active:true,user_type:'INTERNO',profile:'SOCIO'}];
const rows=[{expense_id:'own',company_key:'LIVION',paid_by_user_id:1,status:'AGUARDANDO_REEMBOLSO',reimbursable:true,requested_amount:20,pending_amount:20,incurred_at:'2026-12-08T12:00:00Z'},{expense_id:'other',company_key:'LIVION',paid_by_user_id:2,status:'AGUARDANDO_REEMBOLSO',reimbursable:true,requested_amount:900,pending_amount:900,incurred_at:'2026-12-08T12:00:00Z'}];
function setup(file='expenses-api',isAdmin=false){
 const actor={...users[0],profile:isAdmin?'ADMINISTRADOR':'SOCIO'};let handler;const writes=[];
 const tables={portal_users:[actor,users[1]],expense_companies:[{company_key:'LIVION',active:true}],expense_expenses:rows,expense_reimbursements:[{reimbursement_id:'r1',payee_user_id:1,company_key:'LIVION',payment_amount:20},{reimbursement_id:'r2',payee_user_id:2,company_key:'LIVION',payment_amount:900}],expense_reimbursement_items:[],expense_payment_schedule:[{schedule_id:'s1',payee_user_id:1,company_key:'LIVION'},{schedule_id:'s2',payee_user_id:2,company_key:'LIVION'}],expense_user_company_roles:[],expense_attachments:[{attachment_id:'own-photo',expense_id:'own',bucket:'expense-private',object_path:'own/photo.jpg'},{attachment_id:'other-photo',expense_id:'other',bucket:'expense-private',object_path:'other/photo.jpg'}],portal_entities:[{key:'LIVION',name:'Livion',entity_type:'EMPRESA',active:true}]};
 function query(table){let data=[...(tables[table]||[])],fields='*',single=false;const q={
 select(value){fields=value||'*';return q},eq:(k,v)=>(data=data.filter(r=>String(r[k])===String(v)),q),neq:(k,v)=>(data=data.filter(r=>String(r[k])!==String(v)),q),
 in:(k,values)=>(data=data.filter(r=>values.map(String).includes(String(r[k]))),q),is:(k,v)=>(data=data.filter(r=>r[k]==v),q),
 ilike:(k,v)=>(data=data.filter(r=>String(r[k]).toLowerCase()===String(v).toLowerCase()),q),gte:()=>q,lte:()=>q,order:()=>q,limit:()=>q,
 maybeSingle(){single=true;return q},single(){single=true;return q},insert(value){writes.push([table,value]);return q},update(value){writes.push([table,value]);return q},
 then(resolve,reject){const result=fields==='*'||fields.includes('!inner')?data:data.map(r=>Object.fromEntries(fields.split(',').filter(k=>k in r).map(k=>[k,r[k]])));return Promise.resolve({data:single?result[0]||null:result,error:null}).then(resolve,reject)}
 };return q}
 const db={from:query,rpc:async()=>({data:'test-result',error:null}),storage:{from:()=>({createSignedUrl:async()=>({data:{signedUrl:'private-url'}})})}};
 const source=fs.readFileSync(`supabase/functions/${file}/index.ts`,'utf8').replace(/^import .*createClient.*;\r?\n/m,'').replace(/^const db=createClient.*;\r?\n/m,'const db=globalThis.__db;\n');
 const context=vm.createContext({__db:db,Request,Response,Headers,URL,File,FormData,crypto,atob,console:{error(){}},fetch:async()=>Response.json({id:'ms-1',mail:'ana@example.test'}),Deno:{env:{get:()=>''},serve(fn){handler=fn}}});
 vm.runInContext(stripTypeScriptTypes(source,{mode:'strip'}),context);
 const token='x.'+Buffer.from(JSON.stringify({tid:'911e1aee-070e-421b-ae71-439f01c2263e',azp:'88cf5cba-9f67-467d-8a51-9638200bed52'})).toString('base64url')+'.x';
 async function call(path,body){return handler(new Request(`https://example.test/${file}${path}`,{method:body?'POST':'GET',headers:{authorization:'Bearer '+token,'content-type':'application/json'},body:body?JSON.stringify(body):undefined}))}
 return{call,writes};
}
test('APIs reais com Graph e banco simulados: usuário com todas as ações continua restrito ao titular',async()=>{
 const {call}=setup();
 for(const [path,key,id] of [['/expenses','expenses','paid_by_user_id'],['/dashboard','rows','paid_by_user_id'],['/reimbursements','reimbursements','payee_user_id']]){
  const response=await call(path);assert.equal(response.status,200);const body=await response.json();assert.equal(body[key].length,1,path);assert.equal(body[key][0][id],1,path);
  assert.equal((await call(path+'?person=2')).status,403,path+' direct filter');
 }
});
test('administrador consulta ambas as pessoas; diretório comum retorna somente id e nome',async()=>{
 const {call}=setup('expenses-api',true);const body=await (await call('/expenses')).json();assert.equal(body.expenses.length,2);
 const ordinary=setup();const directory=await (await ordinary.call('/people')).json();assert.equal(directory.people.length,2);assert.deepEqual(Object.keys(directory.people[1]).sort(),['id','name']);
 const boot=await (await ordinary.call('/bootstrap')).json();assert.deepEqual(Object.keys(boot.users.find(u=>u.id===2)).sort(),['id','name']);
});
test('URL de agenda e ações de aprovação/pagamento de terceiros são negadas antes de gravar',async()=>{
 const {call,writes}=setup();assert.equal((await call('/review',{expense_id:'other',action:'APROVAR',approved_amount:900})).status,403);
 assert.equal((await call('/reimbursements',{payee_user_id:2,company_key:'LIVION',items:[{expense_id:'other',amount:900}]})).status,403);
 assert.equal((await call('/reimbursements',{payee_user_id:1,company_key:'LIVION',items:[{expense_id:'other',amount:900}]})).status,403);assert.equal(writes.length,0);
 const schedule=setup('expenses-schedule-api');assert.equal((await schedule.call('/agenda?person=2')).status,403);const list=await (await schedule.call('/agenda')).json();assert.equal(list.agenda.length,1);assert.equal(list.agenda[0].payee_user_id,1);
});
test('edição direta de terceiro é negada mesmo com despesas.administrar',async()=>{
 const {call,writes}=setup('expense-change-api');assert.equal((await call('/change',{expense_id:'other',action:'OPEN_DIRECT_EDIT'})).status,403);assert.equal(writes.length,0);
});
test('anexos e comprovantes de terceiros não são assinados nem aceitam gravação direta',async()=>{
 const {call,writes}=setup();const data=await (await call('/expenses')).json();assert.deepEqual(data.expenses[0].attachments.map(x=>x.attachment_id),['own-photo']);
 assert.equal((await call('/attachment?kind=expense&id=other',{file:'invalid'})).status,403);
 assert.equal((await call('/attachment?kind=reimbursement&id=r2',{file:'invalid'})).status,403);assert.equal(writes.length,0);
});
