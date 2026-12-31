// Quantidades na unidade-base. Nunca se somam produtos, pessoas ou unidades diferentes.
const localDay = new Intl.DateTimeFormat('sv-SE',{timeZone:'America/Sao_Paulo',year:'numeric',month:'2-digit',day:'2-digit'});
const scale = 1000000;
export function micros(n) {
  const q=Number(n), value=Math.round(q*scale);
  if(!Number.isFinite(q) || !Number.isSafeInteger(value) || value<=0 || Math.abs(q*scale-value)>.0001)
    throw Error('Quantidade fora da precisão da unidade-base.');
  return value;
}
const total=events=>events.reduce((sum,x)=>{
  const next=sum+micros(x.qty);
  if(!Number.isSafeInteger(next)) throw Error('Total fora da precisão.');
  return next;
},0);

export function compareEvents({withdrawals=[],returns=[],uses=[],alerts=[],available=true},period={}) {
  const groups=new Map(), warnings=new Set(alerts);
  const {from='',to=''}=period;
  if(from && to && from>to) throw Error('Confira o período informado.');
  for(const [type,source] of [['withdrawals',withdrawals],['returns',returns],['uses',available?uses:[]]]) {
    const duplicates=new Map();
    for(const e of source){
      const id=JSON.stringify([e.id,e.productId]);
      duplicates.set(id,(duplicates.get(id)||0)+1);
    }
    for(const event of source) {
      const {id,personId,person,productId,pn,description,unit,at}=event;
      if(!id||!personId||!productId||!unit||!Number.isFinite(Date.parse(at)) ||
        duplicates.get(JSON.stringify([id,productId]))!==1) {
        warnings.add('Há referências incompletas ou duplicadas fora da soma. Confira a origem.');
        continue;
      }
      const day=localDay.format(new Date(at));
      if((from && day<from) || (to && day>to)) continue;
      const key=JSON.stringify([personId,productId,unit]);
      if(!groups.has(key)) groups.set(key,{key,personId,person,productId,pn,description,unit,
        withdrawals:[],uses:[],returns:[],notes:[]});
      const {qty,serial,type:repairType,purpose}=event;
      groups.get(key)[type].push({id,at,qty,serial,type:repairType,purpose});
    }
  }
  const rows=[];
  for(const row of groups.values()){
    for(const k of ['withdrawals','uses','returns'])
      row[k].sort((a,b)=>a.at.localeCompare(b.at)||a.id.localeCompare(b.id));
    const out=total(row.withdrawals),used=total(row.uses),returned=total(row.returns);
    const diff=out-used-returned;
    if(!Number.isSafeInteger(diff)) throw Error('Diferença fora da precisão.');
    rows.push({...row,out:out/scale,used:available?used/scale:null,returned:returned/scale,
      delta:available?diff/scale:null,pending:available?diff/scale:null,
      state:!available?'unknown':diff===0?'ok':'open'});
  }
  return {rows,alerts:[...warnings],checkedAt:new Date().toISOString()};
}
