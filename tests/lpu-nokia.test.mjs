import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { cents, urgency, related, groupBy, matches, filterRows } from '../cotacoes-lpu-nokia/domain.mjs';
import { APP, permissions, normalize, photoType } from '../supabase/functions/lpu-nokia-api/policy.mjs';
const context = {authenticated:true,user:{email:'test@example.invalid'},userType:'INTERNO',apps:[APP],companies:['RHCS'],actions:[APP+'.visualizar']};
const row = {id:1,css:'1001',pn:'025-11',maker:'Fábrica',description:'Teste',due:'2026-01-31',tim:21579,discount:4079,sent:false,approved:null,notes:''};
const edit = {edit:true,access:false};
test('permissões separadas e acesso direto negado',()=>{
  for (const change of [{authenticated:false},{apps:[]},{companies:[]},{actions:[]},{userType:'CLIENTE'},{userType:'PARCEIRO'}]) {
    assert.throws(()=>permissions({...context,...change}),/FORBIDDEN/);
  }
  assert.deepEqual(permissions(context),{edit:false,access:false});
  assert.deepEqual(permissions({...context,administrator:true}),{edit:true,access:true});
  assert.throws(()=>normalize(row,permissions(context)),/FORBIDDEN/);
  assert.throws(()=>normalize({...row,access_data:{}},edit),/FORBIDDEN/);
  assert.throws(()=>normalize({...row,access_data:{password:'',label:'',url:'javascript:foo'}},{edit:true,access:true}));
});
test('referência TIM e desconto em centavos, sem aceitar preço do cliente',()=>{
  assert.equal(cents('R$ 215,79')-cents('40.79'),17500);
  assert.equal(cents('1.000,87'),100087);
  assert.equal(cents(''),null);
  assert.ok(Number.isNaN(cents('-1')));
  assert.equal(normalize({...row,price:1},edit).price,undefined);
  for (const change of [{discount:30000},{discount:-1},{tim:0.1},{due:'2026-02-30'},{approved:true},{css:''}]) {
    assert.throws(()=>normalize({...row,...change},edit));
  }
  const legacy={...row,css:'',approved:false};
  assert.equal(normalize(legacy,edit,legacy).approved,false);
});
test('histórico por PN mantém números com zeros e não infere perda',()=>{
  const r2={...row,id:2,due:null,css:'',sent:true,approved:true};
  const r3={...row,id:3,pn:'25-11',sent:true,approved:false};
  const items=[r2,r3,row];
  assert.deepEqual(related(items,' 025-11 '),[row,r2]);
  assert.equal(groupBy(items,'pn',0).length,2);
  assert.equal(groupBy(items,'result',0).length,3);
  assert.equal(groupBy(items,'send',0).length,2);
  assert.equal(groupBy(items,'send',1).length,2);
  assert.ok(matches(row,'fabrica'));
  assert.equal(urgency(row,'2026-01-30'),'Em 1 dia');
  assert.equal(urgency(row,'2026-01-31'),'Vence hoje');
  assert.equal(urgency(row,'2026-02-01'),'Vencido');
  assert.equal(urgency({...row,sent:true},'2026-02-01'),'');
});
test('filtros combinados preservam o preço, zeros no PN e cada cotação',()=>{
  const a={...row,price:17500,photos:['TopView'],notes:'Peça de teste'};
  const b={...a,id:2,css:'1002',sent:true};
  const c={...a,id:3,css:'',pn:'25-11',approved:false,photos:[],due:null,tim:null,price:0};
  const d={...a,id:4,css:'1004',sent:true,approved:true};
  const rows=[c,b,a,d];
  const find=filters=>filterRows(rows,filters,'2026-01-30');
  assert.deepEqual(groupBy(rows,'result',0).map(g=>g.items),[[d],[c],[b],[a]]);
  assert.deepEqual(groupBy(rows,'pn',0).map(g=>g.items.length),[3,1]);
  assert.deepEqual(find({selected:{result:['Aguardando','Ganho'],pn:['025-11']},maker:'fabrica',notes:'peca'}),[b,d]);
  assert.deepEqual(find({selected:{css:['Sem CSS'],due:['Sem prazo']},photo:'none'}),[c]);
  assert.deepEqual(find({from:a.due,to:a.due,deadline:'soon',photo:'TopView'}),[a]);
  assert.deepEqual(find({sent:'yes',css:'100',priceMin:'175',priceMax:'175,00',discountMin:'40,79',timMax:'215,79'}),[b,d]);
  assert.deepEqual(find({sent:'no',selected:{result:['Perdido']}}),[c]);
  assert.deepEqual(find({priceMax:'174,99',timMin:'0'}),[]);
  assert.deepEqual(find({search:'sem envio',photo:'partial',description:'tes'}),[a]);
  assert.deepEqual(find({selected:{pn:['25-11']}}),[c]);
  assert.deepEqual(find({repeated:true}),[b,a,d]);
  assert.deepEqual(find({repeated:true,sent:'no'}),[]);
});
test('validar mídia e manifesto exclusivo',()=>{
  assert.equal(photoType(Uint8Array.from([255,216,255])),'image/jpeg');
  assert.throws(()=>photoType(new TextEncoder().encode('<svg/>')),/PHOTO/);
  const manifest=JSON.parse(readFileSync(new URL('../manifest-'+APP+'.webmanifest',import.meta.url)));
  assert.equal(manifest.start_url,'./?app='+APP);
  for (const icon of manifest.icons) {
    const p=readFileSync(new URL('../'+icon.src,import.meta.url));
    assert.equal(p.readUInt32BE(16)+'x'+p.readUInt32BE(20),icon.sizes);
  }
});
