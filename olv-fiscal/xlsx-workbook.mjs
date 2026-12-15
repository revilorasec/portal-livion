import {AppError} from './domain.mjs';

// Read values directly: ExcelJS cell.text throws for merged cells with an empty master.
export function workbookCellValue(value){
  if(value==null)return '';
  if(typeof value==='string'||typeof value==='number'||typeof value==='boolean')return value;
  if(value instanceof Date)return value.toISOString();
  if(Object.hasOwn(value,'result'))return workbookCellValue(value.result);
  if(value.formula||value.sharedFormula)return '';
  if(Array.isArray(value.richText))return value.richText.map(part=>part.text||'').join('');
  if(Object.hasOwn(value,'text'))return String(value.text??'');
  if(value.error)return String(value.error);
  return '';
}

export function createWorkbookReader(ExcelJS){
  return async bytes=>{
    const workbook=new ExcelJS.Workbook();
    try{await workbook.xlsx.load(bytes);}
    catch{throw new AppError(400,'WORKBOOK_READ','Não foi possível ler a planilha. Selecione um arquivo .xlsx válido salvo pelo Excel.');}
    const worksheets=[];
    for(const sheet of workbook.worksheets){
      if(sheet.rowCount>25000||sheet.columnCount>150)throw new AppError(400,'WORKBOOK_LIMIT','Planilha acima do limite de 25.000 linhas e 150 colunas.');
      const rows=[];
      sheet.eachRow({includeEmpty:true},row=>rows.push(Array.from({length:sheet.columnCount},(_,i)=>workbookCellValue(row.getCell(i+1).value))));
      worksheets.push({name:sheet.name,rows});
    }
    return {worksheets};
  };
}
