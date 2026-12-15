import {digits,text} from './rhcs-model.mjs';

// Drafts and authorized XML must describe the same outgoing operation.
// Imported items retain the incoming CFOP in history, never in the outgoing preview.
export function completeReturnDraft(draft,headers=[]){
  const result=structuredClone(draft);
  if(result.type==='VENDA')return result;
  result.itens=(result.itens||[]).map(i=>({...i,cfop:result.cfop}));
  const origins=new Set(result.itens.map(i=>text(i.numnfe_entrada||i.nota_origem)).filter(Boolean));
  const references=headers.filter(n=>origins.has(text(n.numnfe))&&digits(n.c7||n.cnpj)===digits(result.dest?.cnpj)).map(n=>text(n.chave)).filter(k=>/^\d{44}$/.test(k));
  result.referencias=[...new Set([...(result.referencias||[]),...references])];
  result.volumes={...result.volumes};
  for(const k of ['peso_b','peso_l'])if(result.volumes[k]!==''&&result.volumes[k]!=null){const raw=String(result.volumes[k]).trim(),n=Number(raw.includes(',')?raw.replace(/\./g,'').replace(',','.'):raw);if(Number.isFinite(n))result.volumes[k]=Number(n.toFixed(3));}
  return result;
}
