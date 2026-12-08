export function nfeNumberFromHistory(rows,issuer,configuration={},counters=[]){
 const series=Number(configuration.series??issuer.serienfe??1),numbers=rows.filter(row=>Number(row.serie||String(row.numnfe||'').split('/')[1]||1)===series).map(row=>parseInt(row.numnfe,10)||0);
 const last=Math.max(0,...numbers,series===Number(issuer.serienfe||1)?Number(issuer.numnf)||0:0);
 const next=Math.max(last+1,Number(configuration.start)||1,Number(counters.find(c=>c.kind==='NFE'&&Number(c.series)===series)?.next_number)||1);
 return {proxima_nfe:next,serie:String(series).padStart(3,'0'),ultima_nfe:last};
}
export async function nextNFe(repo){const [rows,companies,settings,counters]=await Promise.all([repo.data('GNFE'),repo.data('DADOSEMPRESA'),repo.data('settings'),repo.fiscalCounters?.()||[]]);return nfeNumberFromHistory(rows,companies[0],settings.fiscal?.NFE,counters);}
