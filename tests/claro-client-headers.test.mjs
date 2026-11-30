import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import vm from 'node:vm';
const code=readFileSync(new URL('../integracao/claro-cliente/Code.gs',import.meta.url),'utf8');
function read(changed=true,extraHeader){
 const context=vm.createContext({});vm.runInContext(code,context);
 const fields=vm.runInContext('CLARO_CLIENTE_SAFE_FIELDS',context);
 const renamed={'Descrição':'Descrição do Material',IW:'RESERVA','CÓD. SAP':'Material','BP/SGP/NS (Nº EQUIPAMENTO)':'Nº Equipamento'};
 const headers=[...fields.map(f=>changed?renamed[f]||f:f),'Custo de Triagem','Funcionário que reparou',...(extraHeader?[extraHeader]:[])];
 const values=[headers,headers.map((_,i)=>String(i).padStart(4,'0')),headers.map((_,i)=>i?'dado sem ID':'')];
 const ranges=[];const sheet={getLastRow:()=>3,getLastColumn:()=>headers.length,getRange:(...args)=>{ranges.push(args);return {getDisplayValues:()=>values,getFormulas:()=>[['=HOJE()'],['']]}}};
 const rows=context.readSafeClaroRows_(sheet);return {rows,fields,ranges};
}
test('nomes atuais e anteriores produzem os mesmos campos seguros e IDs',()=>{
 const original=read(false),current=read(true);assert.equal(JSON.stringify(current.rows),JSON.stringify(original.rows));
 assert.equal(current.rows.length,1);assert.equal(current.rows[0].ID,'0000');assert.equal(current.rows[0]['Descrição'],'0016');assert.equal(current.rows[0]['CÓD. SAP'],'0018');assert.equal(current.rows[0]['BP/SGP/NS (Nº EQUIPAMENTO)'],'0021');assert.equal(current.rows[0]._entregaFormula,true);
 assert.equal(Object.keys(current.rows[0]).length,34);assert.equal('Custo de Triagem' in current.rows[0],false);assert.equal('Funcionário que reparou' in current.rows[0],false);
 assert.deepEqual(current.ranges[1],[2,33,2,1]);
});
test('duas colunas candidatas para o mesmo campo falham sem escolher uma silenciosamente',()=>{
 assert.throws(()=>read(true,'Descrição'),/Colunas ambíguas para: Descrição/);
});
