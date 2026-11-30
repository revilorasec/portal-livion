import test from 'node:test';
import assert from 'node:assert/strict';
import {readSourceRows} from '../supabase/functions/claro-data/source-payload.mjs';

test('erro de cabeçalho com HTTP 200 nunca vira base vazia',()=>{
 assert.throws(()=>readSourceRows({ok:false,error:'Colunas obrigatórias não encontradas: Descrição, IW, CÓD. SAP, BP/SGP/NS (Nº EQUIPAMENTO)',updatedAt:new Date().toISOString()}),/SOURCE_ERROR.*Colunas obrigatórias/);
 assert.throws(()=>readSourceRows({error:'Leitura recusada',rows:[]}),/SOURCE_ERROR/);
 for(const invalid of [{ok:true},{rows:{}},null,{}])assert.throws(()=>readSourceRows(invalid),/SOURCE_FORMAT/);
});
test('respostas válidas distinguem lista vazia explícita de resposta sem registros',()=>{
 const rows=[{ID:'CLARO0001','Nº de Série':'001'}];
 assert.equal(readSourceRows(rows),rows);assert.equal(readSourceRows({rows}),rows);assert.equal(readSourceRows({data:rows}),rows);assert.deepEqual(readSourceRows({rows:[]}),[]);
});
