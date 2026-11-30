/** Read-only, client-safe Claro endpoint. Public field names stay stable. */
const CLARO_CLIENTE_CONFIG = {
  SPREADSHEET_ID: '1qNkjziGVqfn1cK_0UOMdM5TYM7tjPCNwP03ByFDKtag',
  SHEET_NAME: 'CLARO_BD',
  DELIVERY_DATE_HEADER: 'Data Entrega na Claro'
};
const CLARO_CLIENTE_SAFE_FIELDS = [
  'ID','Tipo de reparo','Urgência','Onde está','SLA Claro','Dias na Livion',
  'Nota Fiscal Claro','Data Emisão Nota fiscal','Centro','REGIONAL','UF - REGIONAL','CD','CD ou EA',
  'Data recebimento na Livion','Part. Number','Nº de Série','Descrição','IW','CÓD. SAP','Linha LPU',
  'Valor Reparo','BP/SGP/NS (Nº EQUIPAMENTO)','Família','Part. Number Devolvido','Nº de Série Devolvido',
  'Fabricante da unidade','Status','Detalhe do Status','Data Expedição','Caixa','Nota fiscal retorno',
  'Data nota fiscal de retorno','Data Entrega na Claro'
];
function doGet(e) {
  try {
    const action = String((e && e.parameter && e.parameter.acao) || '').toLowerCase();
    const context = openClaroClientSheet_();
    if (action === 'teste') return jsonResponse_({ok:true,message:'Acesso ao banco da Claro confirmado para o portal do cliente.',spreadsheet:context.spreadsheet.getName(),sheet:context.sheet.getName(),lastRow:context.sheet.getLastRow(),lastColumn:context.sheet.getLastColumn(),safeFieldCount:CLARO_CLIENTE_SAFE_FIELDS.length,updatedAt:new Date().toISOString()});
    const rows = readSafeClaroRows_(context.sheet);
    return jsonResponse_({ok:true,source:'Google Sheets - Portal Cliente Claro',updatedAt:new Date().toISOString(),total:rows.length,safeFields:CLARO_CLIENTE_SAFE_FIELDS,rows:rows});
  } catch (error) {
    return jsonResponse_({ok:false,error:error && error.message ? error.message : String(error),updatedAt:new Date().toISOString()});
  }
}
function testarAcessoNoEditor() {
  const context = openClaroClientSheet_();
  const result = {ok:true,message:'Acesso ao banco da Claro confirmado para o portal do cliente.',spreadsheet:context.spreadsheet.getName(),sheet:context.sheet.getName(),lastRow:context.sheet.getLastRow(),lastColumn:context.sheet.getLastColumn(),safeFieldCount:CLARO_CLIENTE_SAFE_FIELDS.length,updatedAt:new Date().toISOString()};
  Logger.log(JSON.stringify(result,null,2));return result;
}
function openClaroClientSheet_() {
  const spreadsheet = SpreadsheetApp.openById(CLARO_CLIENTE_CONFIG.SPREADSHEET_ID);
  const sheet = spreadsheet.getSheetByName(CLARO_CLIENTE_CONFIG.SHEET_NAME);
  if (!sheet) throw new Error('A aba '+CLARO_CLIENTE_CONFIG.SHEET_NAME+' não foi encontrada.');
  return {spreadsheet:spreadsheet,sheet:sheet};
}
function readSafeClaroRows_(sheet) {
  const lastRow = sheet.getLastRow();
  const lastColumn = sheet.getLastColumn();
  if (lastRow < 2 || lastColumn < 1) return [];
  const values = sheet.getRange(1,1,lastRow,lastColumn).getDisplayValues();
  const headers = values[0].map(function(header) { return String(header || '').trim(); });
  const headerIndex = {};
  headers.forEach(function(header,index) { if (header) headerIndex[header] = index; });
  // Keep the public field names stable when source headers are renamed.
  const aliases = {
    'Descrição': ['Descrição do Material'],
    'IW': ['RESERVA'],
    'CÓD. SAP': ['Material'],
    'BP/SGP/NS (Nº EQUIPAMENTO)': ['Nº Equipamento']
  };
  const normalizedHeader = function(value) {
    return String(value || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toUpperCase().replace(/[^A-Z0-9]/g, '');
  };
  CLARO_CLIENTE_SAFE_FIELDS.forEach(function(field) {
    const names = [field].concat(aliases[field] || []).map(normalizedHeader);
    const matches = [];
    headers.forEach(function(header,index) {
      if (names.indexOf(normalizedHeader(header)) !== -1) matches.push(index);
    });
    if (matches.length > 1) throw new Error('Colunas ambíguas para: ' + field);
    if (matches.length === 1) headerIndex[field] = matches[0];
  });
  const missing = CLARO_CLIENTE_SAFE_FIELDS.filter(function(field) { return headerIndex[field] === undefined; });
  if (missing.length) throw new Error('Colunas obrigatórias não encontradas: '+missing.join(', '));
  const deliveryColumnIndex = headerIndex[CLARO_CLIENTE_CONFIG.DELIVERY_DATE_HEADER];
  const deliveryFormulas = sheet.getRange(2,deliveryColumnIndex+1,lastRow-1,1).getFormulas();
  return values.slice(1).map(function(row,rowIndex) {
    const id = String(row[headerIndex.ID] || '').trim();if (!id) return null;
    const record = {};
    CLARO_CLIENTE_SAFE_FIELDS.forEach(function(field) { record[field] = row[headerIndex[field]] || ''; });
    const formula = String((deliveryFormulas[rowIndex] || [])[0] || '').toUpperCase();
    record._entregaFormula = formula.indexOf('HOJE(') !== -1 || formula.indexOf('TODAY(') !== -1;
    return record;
  }).filter(function(record) { return record !== null; });
}
function jsonResponse_(payload) {
  return ContentService.createTextOutput(JSON.stringify(payload)).setMimeType(ContentService.MimeType.JSON);
}
