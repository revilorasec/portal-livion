const test=require('node:test'),assert=require('node:assert/strict'),E=require('../desempenho-funcionarios/bonus-evolution.js');
const saved={month:'2026-10',statement:{month:'2026-10',config:{},result:{repaired:97,irreparable:24,repairability:97/121*100,bonus:213.4}}};
test('historical record wins over absent/changed live source; absence is not a zero',()=>{
 const args={name:'LUIS FERNANDO',client:'',records:[saved],hasRows:()=>false,calculate:()=>{throw Error('must not recalculate saved month')}};
 const p=E.point({...args,month:'2026-10'});assert.equal(p.statement.result.repaired,97);assert.equal(p.registered,true);
 const missing=E.point({...args,month:'2026-09'});assert.equal(missing.available,false);assert.equal(missing.statement.result.repaired,null);
 const zero=E.point({...args,month:'2026-10',records:[{month:'2026-10',statement:{month:'2026-10',result:{repaired:0,bonus:0}}}]});assert.equal(zero.available,true);assert.equal(zero.statement.result.repaired,0);
});
test('selection spans exact 1, 2, 10 and 36 months and uses canonical month',()=>{
 for(const n of [1,2,10,36]){const seq=E.sequence('2026-11',n);assert.equal(seq.length,n);assert.equal(seq.at(-1),'2026-11');}
 assert.deepEqual(E.sequence('2026-11',2),['2026-10','2026-11']);assert.equal(E.currentMonth(new Date('2026-12-01T01:00:00Z')),'2026-11');
});
test('single chart keeps metric units honest, gaps, positive-base and percentage-point comparisons',()=>{
 const series=[{statement:saved.statement},{statement:{month:'2026-11',result:{repaired:113,bonus:271.2,repairability:113/163*100}}}];
 const keys=['repairability','bonus','repaired'],lines=E.indexed(series,keys);assert.deepEqual(lines.map(l=>l.data[0]),[100,100,100]);assert.ok(lines[0].data[1]<100);assert.ok(lines[1].data[1]>100);assert.match(E.change(series,'repairability'),/-10,84 p.p./);assert.match(E.change(series,'repaired'),/\+16 peças/);
 assert.match(E.svg(series,keys),/271/);assert.match(E.svg(series,keys),/69,33%/);
 const zero=[{statement:{month:'2026-10',result:{bonus:0}}},series[1]];assert.deepEqual(E.indexed(zero,['bonus'])[0].data,[null,null]);
});
