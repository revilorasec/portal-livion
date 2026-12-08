import {AppError} from './domain.mjs';
// Verified against the official SVRS table on 2026-12-08. Codes are strings:
// leading zeroes are part of both the CST and cClassTrib.
export const RTC_SOURCE='https://dfe-portal.svrs.rs.gov.br/Cff/ClassificacaoTributaria';
export const RTC_CLASSES=Object.freeze({
 '410999':{cst:'410',description:'Operações não onerosas sem previsão de tributação, não especificadas anteriormente',calculated:false},
 '000001':{cst:'000',description:'Situações tributadas integralmente pelo IBS e CBS.',calculated:true},
});
const fail=message=>{throw new AppError(400,'RTC_VALIDATION',message);};
const tag=(name,value)=>'<'+name+'>'+value+'</'+name+'>';
const money=n=>(n/100n)+'.'+(n%100n).toString().padStart(2,'0');
function rate(value,label){const s=String(value??'').replace(',','.');if(!/^\d{1,3}(?:\.\d{1,4})?$/.test(s)||Number(s)>100)fail('Informe a alíquota '+label+' entre 0 e 100%, com até quatro casas decimais.');const [w,f='']=s.split('.');return {xml:w+'.'+f.padEnd(4,'0'),scaled:BigInt(w)*10000n+BigInt(f.padEnd(4,'0'))};}
export function rtcItem(profile,payload,item,index,cents,{issuedAt,crt='1'}={}){
 const rtc=profile?.rtc,entry=rtc?.items?.[index]||rtc;
 if(!rtc?.reviewed||!entry)fail('Confira e preencha IBS/CBS na emissão antes de transmitir.');
 const classification=RTC_CLASSES[entry.cClassTrib];
 if(!classification||classification.cst!==entry.cst)fail('CST e cClassTrib incompatíveis ou classificação ainda não implementada. Consulte a tabela oficial de IBS/CBS.');
 const head=tag('CST',entry.cst)+tag('cClassTrib',entry.cClassTrib),zero={base:0n,uf:0n,municipal:0n,cbs:0n};
 if(!classification.calculated){
  if(rtc.nonOnerousConfirmed!==true||payload.type==='VENDA'&&profile.paymentCode!=='90')fail('O código 410999 exige operação não onerosa confirmada, sem venda ou pagamento pelos bens.');
  if(['base','ibsUF','ibsMun','cbs'].some(k=>entry[k]!=null&&entry[k]!==''&&Number(String(entry[k]).replace(',','.'))!==0))fail('CST 410 não permite informar base ou alíquotas de IBS/CBS.');
  return {...zero,xml:'<IBSCBS>'+head+'</IBSCBS>',cst:entry.cst,cClassTrib:entry.cClassTrib};
 }
 if(crt==='1'&&rtc.regularConfirmed!==true)fail('A tributação integral exige confirmação da apuração regular de IBS/CBS da RH Comércio. A opção de 2027 não foi presumida pelo sistema.');
 // Do not silently select a future regime or carry a 2026 test rate into 2027.
 if(!/^\d{4}$/.test(String(rtc.rateYear||''))||Number(rtc.rateYear)!==Number(issuedAt?.slice(0,4)))fail('Confirme o ano das alíquotas de IBS/CBS para a data desta emissão.');
 const uf=rate(entry.ibsUF,'do IBS estadual'),municipal=rate(entry.ibsMun,'do IBS municipal'),cbs=rate(entry.cbs,'da CBS');
 if(entry.base!=null&&entry.base!==''&&Math.round(Number(entry.base)*100)!==Number(cents))fail('A base IBS/CBS desta modalidade deve corresponder ao valor do item. Operações com exclusões exigem enquadramento específico.');
 const calc=r=>(cents*r.scaled+500000n)/1000000n,values={base:cents,uf:calc(uf),municipal:calc(municipal),cbs:calc(cbs)};
 const group='<gIBSCBS>'+tag('vBC',money(cents))+'<gIBSUF>'+tag('pIBSUF',uf.xml)+tag('vIBSUF',money(values.uf))+'</gIBSUF><gIBSMun>'+tag('pIBSMun',municipal.xml)+tag('vIBSMun',money(values.municipal))+'</gIBSMun>'+tag('vIBS',money(values.uf+values.municipal))+'<gCBS>'+tag('pCBS',cbs.xml)+tag('vCBS',money(values.cbs))+'</gCBS></gIBSCBS>';
 return {...values,xml:'<IBSCBS>'+head+group+'</IBSCBS>',cst:entry.cst,cClassTrib:entry.cClassTrib};
}
export function rtcTotals(items){
 const sum=key=>items.reduce((total,i)=>total+i[key],0n),v=k=>money(sum(k));
 // For CST 410 the calculation group is forbidden, and no IBSCBSTot is emitted
 // when every item is non-taxed (same indicator as the official CST table).
 if(items.every(i=>i.cst==='410'))return '';
 const part=(name,key)=>'<'+name+'>'+tag('vDif','0.00')+tag('vDevTrib','0.00')+tag(key,v(key==='vIBSUF'?'uf':'municipal'))+'</'+name+'>';
 return '<IBSCBSTot>'+tag('vBCIBSCBS',v('base'))+'<gIBS>'+part('gIBSUF','vIBSUF')+part('gIBSMun','vIBSMun')+tag('vIBS',money(sum('uf')+sum('municipal')))+tag('vCredPres','0.00')+tag('vCredPresCondSus','0.00')+'</gIBS><gCBS>'+tag('vDif','0.00')+tag('vDevTrib','0.00')+tag('vCBS',v('cbs'))+tag('vCredPres','0.00')+tag('vCredPresCondSus','0.00')+'</gCBS></IBSCBSTot>';
}
