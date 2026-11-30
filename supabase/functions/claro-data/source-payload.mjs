// An upstream JSON error can arrive with HTTP 200. Never turn it into an empty database.
export function readSourceRows(payload) {
 if(payload?.ok===false||payload?.error)throw new Error('SOURCE_ERROR: '+String(payload?.error||'A planilha recusou a leitura.').slice(0,500));
 const rows=Array.isArray(payload)?payload:payload?.rows??payload?.data;
 if(!Array.isArray(rows))throw new Error('SOURCE_FORMAT');
 return rows;
}
