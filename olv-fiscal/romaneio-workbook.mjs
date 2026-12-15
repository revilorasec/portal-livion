const text=v=>String(v??'').trim();
const norm=v=>text(v).normalize('NFD').replace(/[\u0300-\u036f]/g,'').toUpperCase().replace(/[^A-Z0-9]+/g,' ').trim();
const fail=message=>{throw Error(message);};
export function excelNumber(value){if(typeof value==='number')return value;let v=text(value).replace(/kg|R\$|\s/gi,'');if(v.includes(','))v=v.replace(/\./g,'').replace(',','.');return Number(v)||0;}
export function workbookRomaneio(workbook,mapRows,mapping={}){
 const sheets=workbook.worksheets,rom=sheets.find(s=>norm(s.name).includes('ROMANEIO')),weight=sheets.find(s=>norm(s.name).includes('PESAGEM'));
 if(!rom)fail("A aba '02 Romaneio v2' não foi encontrada.");if(!weight)fail("A aba '01 Pesagem v2' não foi encontrada.");
 const mapped=mapRows(rom.rows,mapping);if(mapped.mapeamento){mapped.mapeamento.aba=rom.name;return mapped;}
 const header=weight.rows.findIndex(row=>row.some(v=>norm(v).includes('CAIXA'))&&row.some(v=>/STATUS (?:DA NF|NOTA)/.test(norm(v))));if(header<0)fail('Não foi localizado o cabeçalho de pesagem e status das notas.');
 const titles=weight.rows[header].map(norm),nfCandidates=titles.map((v,i)=>/^(?:NF E|NFE|NF|NOTA(?: FISCAL)?|NUMERO DA NF)(?: |$)/.test(v)&&! /\b(?:DEVOLUCAO|RETORNO|SAIDA|EMITENTE)\b/.test(v)?i:-1).filter(i=>i>=0);
 if(nfCandidates.length!==1)fail('Identifique uma única coluna de NF de origem na pesagem.');
 const find=(...aliases)=>titles.findIndex(t=>aliases.some(a=>t.includes(a))),colStatus=find('STATUS DA NF','STATUS NOTA'),colYear=find('ANO'),colBox=find('CAIXA'),colWeight=find('PESO'),colPieces=find('PECAS NA CAIXA','QUANTIDADE'),notes={},boxes=[];
 for(const row of weight.rows.slice(header+1)){const number=text(row[nfCandidates[0]]).match(/\d{3,10}/)?.[0],status=norm(row[colStatus]);if(number&&status){if(!['TOTAL','PARCIAL','PARCIAL E FINAL'].includes(status))fail('Status desconhecido para a NF '+number+': '+status+'.');let year='';if(colYear>=0&&text(row[colYear])){const n=Math.trunc(excelNumber(row[colYear]));if(n<1900||n>2200)fail('Ano inválido para a NF '+number+'.');year=String(n);}if(notes[number]&&(notes[number].status!==status||year&&notes[number].ano&&notes[number].ano!==year))fail('A NF '+number+' possui status ou anos divergentes na pesagem.');notes[number]={status,ano:year||notes[number]?.ano||''};}
  if(colBox>=0&&text(row[colBox]))boxes.push({caixa:text(row[colBox]),peso:excelNumber(row[colWeight]),pecas:excelNumber(row[colPieces])});
 }
 const label=(...labels)=>{for(const row of weight.rows)for(let i=0;i<row.length-1;i++)if(labels.includes(norm(row[i])))return excelNumber(row[i+1]);return 0;};
 const peso=label('PESO TOTAL')||boxes.reduce((s,b)=>s+b.peso,0),volumes=label('VOLUMES')||boxes.length,total=label('TOTAL PECAS'),pieces=mapped.items.reduce((s,i)=>s+i.quantidade,0),avisos=[];
 if(peso<=0)fail('Peso total vazio ou inválido na aba de pesagem.');if(volumes<=0)fail('Quantidade de volumes vazia ou inválida na aba de pesagem.');if(total>0&&total!==pieces)avisos.push('A pesagem informa '+total+' peças, mas o romaneio possui '+pieces+'.');
 for(const item of mapped.items){const info=notes[item.nf];if(!info)fail('A NF de origem '+item.nf+' aparece no romaneio, mas não possui status TOTAL, PARCIAL ou PARCIAL E FINAL na pesagem.');if(!info.ano&&!avisos.includes('A NF '+item.nf+' não possui ano informado na pesagem.'))avisos.push('A NF '+item.nf+' não possui ano informado na pesagem.');}
 return {...mapped,metadata:{peso:Number(peso.toFixed(3)),volumes,notas:notes,caixas:boxes,avisos}};
}
