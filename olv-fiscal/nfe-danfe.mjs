import {itemCents} from './fiscal-xml.mjs';
import {rtcItem,simplesActivity} from './fiscal-rtc.mjs';

const list=v=>Array.isArray(v)?v:v?[v]:[];
const clean=v=>String(v??'').normalize('NFC').replace(/[–—]/g,'-').replace(/[^\x20-\x7e\n\u00a0-\u00ff]/g,' ');
const val=(v,d=2)=>v==null||v===''?'':Number(v).toLocaleString('pt-BR',{minimumFractionDigits:d,maximumFractionDigits:d});
const docnum=v=>String(v??'').replace(/\D/g,'').padStart(9,'0').replace(/(\d{3})(\d{3})(\d{3})/,'$1.$2.$3');
const cnpj=v=>String(v??'').replace(/\D/g,'').replace(/^(\d{2})(\d{3})(\d{3})(\d{4})(\d{2})$/,'$1.$2.$3/$4-$5');
const date=v=>!v?'':/^\d{4}-\d{2}-\d{2}$/.test(v)?v.slice(8,10)+'/'+v.slice(5,7)+'/'+v.slice(0,4):new Date(v).toLocaleDateString('pt-BR',{timeZone:'America/Sao_Paulo'});
const crtName={'1':'1 - Simples Nacional','2':'2 - Simples Nacional, excesso de sublimite','3':'3 - Regime Normal','4':'4 - Simples Nacional - MEI'};
const asAddress=(r={})=>({xLgr:r.endereco||r.enderemi||'',nro:r.numero_end||r.numero||'',xBairro:r.bairro||r.bairroemi||'',xMun:r.cidade||'',UF:/^[A-Z]{2}$/.test(r.uf||'')?r.uf:r.estado||'',CEP:r.cep||'',fone:r.fone||r.tel||''});

export function draftDANFEModel(draft,issuer={}){
 const profile=draft.fiscal,issuedAt=draft.data_emissao||draft.updatedAt||draft.createdAt||new Date().toISOString(),crt=String(issuer.crt||'1').match(/^[1-4]/)?.[0]||'1';
 let pending=!profile?.rtc?.reviewed;
 const details=(draft.itens||[]).map((i,index)=>{
  let reform=!profile?.rtc?.reviewed&&['5916','6916'].includes(draft.cfop)?{CST:'410',cClassTrib:'410999',proposed:true}:undefined;
  if(profile?.rtc?.reviewed)try{
   const r=rtcItem(profile,draft,i,index,itemCents(i),{issuedAt,crt});
   reform={CST:r.cst,cClassTrib:r.cClassTrib};
   if(r.cst==='000'){const entry=profile.rtc.items?.[index]||profile.rtc;reform.gIBSCBS={vBC:Number(r.base)/100,gIBSUF:{pIBSUF:entry.ibsUF,vIBSUF:Number(r.uf)/100},gIBSMun:{pIBSMun:entry.ibsMun,vIBSMun:Number(r.municipal)/100},gCBS:{pCBS:entry.cbs,vCBS:Number(r.cbs)/100}};}
  }catch{pending=true;}
  return {prod:{cProd:i.codigo,xProd:i.descricao,NCM:i.ncm,CFOP:draft.cfop,uCom:i.unidade,qCom:i.quantidade,vUnCom:i.vlr_unit,vProd:Number(itemCents(i))/100,cAtivSN:reform?.proposed?'90':reform?simplesActivity(profile,index,{issuedAt,crt}):''},
   imposto:{ICMS:profile?{ICMSSN:{orig:i.origem||'0',CSOSN:profile.csosn}}:{},IBSCBS:reform}};
 });
 const total=Number((draft.itens||[]).reduce((sum,i)=>sum+itemCents(i),0n))/100;
 let rtcTotal;
 if(!pending){const sum=path=>details.reduce((n,d)=>n+Number(path(d.imposto.IBSCBS)||0),0);rtcTotal={gCBS:{vCBS:sum(r=>r?.gIBSCBS?.gCBS?.vCBS)},gIBS:{gIBSUF:{vIBSUF:sum(r=>r?.gIBSCBS?.gIBSUF?.vIBSUF)},gIBSMun:{vIBSMun:sum(r=>r?.gIBSCBS?.gIBSMun?.vIBSMun)}}};}
 return {draft:true,status:'RASCUNHO',environment:draft.onlyHomologation?2:1,number:draft.nnf,series:draft.serie||'001',key:'',protocol:'',taxPending:pending,
  info:{ide:{natOp:draft.natureza,tpNF:'1',dhEmi:issuedAt,dhSaiEnt:draft.data_saida||''},
   emit:{xNome:issuer.razao||issuer.nome||'RH Comércio',CNPJ:issuer.cnpj,IE:issuer.ie,IM:issuer.im,CRT:crt,enderEmit:asAddress(issuer)},
   dest:{xNome:draft.dest?.nome,CNPJ:draft.dest?.cnpj,IE:draft.dest?.ie,enderDest:asAddress(draft.dest)},
   det:details,total:{ICMSTot:{vProd:total,vNF:total,vFrete:0,vSeg:0,vDesc:0,vOutro:0,...(profile?{vBC:0,vICMS:0,vBCST:0,vST:0,vIPI:0}:{})},IBSCBSTot:rtcTotal},
   transp:{modFrete:draft.transp?.modfrete,transporta:{xNome:draft.transp?.nome,CNPJ:draft.transp?.cnpj,IE:draft.transp?.ie,xEnder:draft.transp?.endereco,xMun:draft.transp?.cidade,UF:draft.transp?.uf},vol:{qVol:draft.volumes?.qvol,esp:draft.volumes?.especie,marca:draft.volumes?.marca,nVol:draft.volumes?.numero,pesoB:draft.volumes?.peso_b,pesoL:draft.volumes?.peso_l}},
   infAdic:{infCpl:draft.infcpl||''}},references:draft.referencias||[]};
}

export function createNFeDANFE({PDFDocument,StandardFonts,rgb},bwip){
 return async model=>{
  const pdf=await PDFDocument.create(),font=await pdf.embedFont(StandardFonts.Helvetica),bold=await pdf.embedFont(StandardFonts.HelveticaBold),black=rgb(0,0,0),red=rgb(.7,.05,.05);
  const info=model.info||{},emit=info.emit||{},dest=info.dest||{},ide=info.ide||{},totals=info.total||{},tax=totals.ICMSTot||{},rtc=totals.IBSCBSTot||{};
  const W=555.28,M=20;let page,y;
  pdf.setTitle((model.draft?'Rascunho sem valor fiscal':'DANFE')+' - NF-e '+model.number+'/'+String(model.series).padStart(3,'0'));pdf.setAuthor('OLV Fiscal RHCS');
  const draw=(v,x,top,size=7.5,strong=false,color=black)=>{const s=clean(v).replace(/\n/g,' ');if(s)page.drawText(s,{x,y:top-size,size,font:strong?bold:font,color});};
  const wrap=(v,width,size=7.5,strong=false)=>{const f=strong?bold:font,out=[];for(const paragraph of clean(v).split(/\n/)){let line='';for(let word of paragraph.split(/\s+/)){if(!word)continue;while(f.widthOfTextAtSize(word,size)>width){let n=1;while(n<word.length&&f.widthOfTextAtSize(word.slice(0,n+1),size)<=width)n++;if(line){out.push(line);line='';}out.push(word.slice(0,n));word=word.slice(n);}if(f.widthOfTextAtSize((line?line+' ':'')+word,size)>width&&line){out.push(line);line=word;}else line+=(line?' ':'')+word;}if(line)out.push(line);}return out;};
  const rect=(x,top,w,h)=>page.drawRectangle({x,y:top-h,width:w,height:h,borderWidth:.5,borderColor:black});
  const textBlock=(v,x,top,w,size=7.5,strong=false,max=99)=>wrap(v,w,size,strong).slice(0,max).forEach((s,i)=>draw(s,x,top-i*(size+1.5),size,strong));
  const cell=(label,value,x,top,w,h=23,size=7.5)=>{rect(x,top,w,h);let ls=5.2;while(ls>4&&font.widthOfTextAtSize(clean(label),ls)>w-4)ls-=.2;draw(label,x+2,top-2,ls);textBlock(value,x+3,top-10,w-6,size,false,Math.max(1,Math.floor((h-10)/(size+1.5))));};
  const row=(fields,h=23)=>{let x=M;for(const [label,value,width]of fields){const w=width??W/fields.length;cell(label,value,x,y,w,h);x+=w;}y-=h;};
  const section=label=>{y-=4;draw(label,M,y,7,true);y-=10;};
  const newPage=()=>{page=pdf.addPage([595.28,841.89]);y=825;if(model.draft||Number(model.environment)===2||model.status==='CANCELADO'){
   draw(model.status==='CANCELADO'?'DOCUMENTO CANCELADO':model.draft?'RASCUNHO - NÃO TRANSMITIDO - SEM VALOR FISCAL':'HOMOLOGAÇÃO - SEM VALOR FISCAL',M,y,11,true,red);y-=20;
  }};
  newPage();
  const receiptTop=y;cell('RECEBEMOS DE '+clean(emit.xNome).toUpperCase(),'OS PRODUTOS/SERVIÇOS CONSTANTES DA NF-e INDICADA AO LADO',M,y,W-100,16,6);cell('NF-e','Nº '+docnum(model.number)+' / SÉRIE '+String(model.series).padStart(3,'0'),M+W-100,y,100,32,7);
  cell('DATA DE RECEBIMENTO','',M,y-16,120,16);cell('IDENTIFICAÇÃO E ASSINATURA DO RECEBEDOR','',M+120,y-16,W-220,16);y=receiptTop-37;
  rect(M,y,225,82);textBlock(emit.xNome,M+5,y-6,215,10,true,2);const ea=emit.enderEmit||{};
  textBlock([ea.xLgr,ea.nro,ea.xBairro].filter(Boolean).join(', '),M+5,y-35,215,7.5,false,2);draw([ea.xMun,ea.UF,'CEP '+(ea.CEP||'')].filter(Boolean).join(' / '),M+5,y-58,7);draw('Fone: '+(ea.fone||''),M+5,y-70,7);
  rect(M+225,y,100,82);draw('DANFE',M+252,y-5,16,true);textBlock('DOCUMENTO AUXILIAR DA NOTA FISCAL ELETRÔNICA',M+229,y-24,92,5.8,false,2);draw('0 - ENTRADA   1 - SAÍDA: '+(ide.tpNF||'1'),M+228,y-43,5.8);draw('Nº '+docnum(model.number),M+231,y-55,9,true);draw('SÉRIE '+String(model.series).padStart(3,'0'),M+237,y-69,8,true);
  rect(M+325,y,W-325,82);if(model.key&&bwip){const bytes=await bwip.toBuffer({bcid:'code128',text:model.key,scale:2,height:10,includetext:false}),png=await pdf.embedPng(bytes);page.drawImage(png,{x:M+332,y:y-34,width:W-339,height:29});}
  draw('CHAVE DE ACESSO',M+328,y-37,5.2);textBlock(model.key?String(model.key).replace(/(.{4})/g,'$1 ').trim():'SEM CHAVE DE ACESSO - RASCUNHO',M+329,y-47,W-333,7.2,true,2);
  textBlock(model.draft?'Documento de conferência. Nenhuma NF-e foi transmitida.':'Consulte a autenticidade no portal nacional da NF-e: www.nfe.fazenda.gov.br/portal',M+329,y-67,W-333,5.3,false,2);y-=82;
  row([['NATUREZA DA OPERAÇÃO',ide.natOp,355],['PROTOCOLO DE AUTORIZAÇÃO DE USO',model.draft?'NÃO TRANSMITIDO':model.protocol,200.28]]);
  row([['INSCRIÇÃO ESTADUAL',emit.IE,185],['INSCRIÇÃO ESTADUAL DO SUBSTITUTO TRIBUTÁRIO',emit.IEST,185],['CNPJ / CPF',cnpj(emit.CNPJ||emit.CPF),185.28]]);
  row([['CÓDIGO DO REGIME TRIBUTÁRIO',crtName[emit.CRT]||emit.CRT,277.64],['TIPO DE REGIME DE APURAÇÃO DO IBS E DA CBS',emit.tpRegimeIBSCBS?String(emit.tpRegimeIBSCBS)+' - Conforme XML':'',277.64]]);
  section('DESTINATÁRIO / REMETENTE');const da=dest.enderDest||{};
  row([['NOME / RAZÃO SOCIAL',dest.xNome,360],['CNPJ / CPF',cnpj(dest.CNPJ||dest.CPF),115],['DATA DE EMISSÃO'+(model.draft?' PREVISTA':''),date(ide.dhEmi||ide.dEmi),80.28]]);
  row([['ENDEREÇO',[da.xLgr,da.nro].filter(Boolean).join(', '),290],['BAIRRO / DISTRITO',da.xBairro,105],['CEP',da.CEP,80],['DATA ENTRADA / SAÍDA',date(ide.dhSaiEnt||ide.dSaiEnt),80.28]]);
  const exitHour=ide.dhSaiEnt?.includes('T')?(model.draft?new Date(ide.dhSaiEnt).toLocaleTimeString('pt-BR',{timeZone:'America/Sao_Paulo'}):ide.dhSaiEnt.slice(11,19)):'';
  row([['MUNICÍPIO',da.xMun,190],['FONE / FAX',da.fone,90],['UF',da.UF,25],['INSCRIÇÃO ESTADUAL',dest.IE,170],['HORA DE SAÍDA',exitHour,80.28]]);
  section('TOTAL DOS PRODUTOS E TOTAL DA NOTA');
  row([['VALOR TOTAL DOS PRODUTOS',val(tax.vProd)],['VALOR DO FRETE',val(tax.vFrete)],['VALOR DO SEGURO',val(tax.vSeg)],['DESCONTO',val(tax.vDesc)],['OUTRAS DESPESAS',val(tax.vOutro)]]);
  row([['VALOR TOTAL DA NOTA',val(totals.vNFTot??tax.vNF)]]);
  section('TOTAL DO ICMS / IPI');row([['BASE DE CÁLCULO DO ICMS',val(tax.vBC)],['VALOR DO ICMS',val(tax.vICMS)],['BASE DE CÁLCULO DO ICMS ST',val(tax.vBCST)],['VALOR DO ICMS ST',val(tax.vST)],['VALOR DO IPI',val(tax.vIPI)]]);
  if([tax.vFCP,tax.vFCPST,tax.vICMSUFDest,tax.vFCPUFDest].some(v=>Number(v)>0))row([['VALOR DO FCP',val(tax.vFCP)],['FCP RETIDO POR ST',val(tax.vFCPST)],['DIFAL NA UF DE DESTINO',val(tax.vICMSUFDest)],['FCP NA UF DE DESTINO',val(tax.vFCPUFDest)]]);
  section('TOTAL DO IBS / CBS / IS');row([['VALOR DA CBS',val(rtc.gCBS?.vCBS)],['VALOR DO IBS UF',val(rtc.gIBS?.gIBSUF?.vIBSUF)],['VALOR DO IBS MUNICÍPIO',val(rtc.gIBS?.gIBSMun?.vIBSMun)],['VALOR DO IMPOSTO SELETIVO',val(totals.ISTot?.vIS)]]);
  if(rtc.gMono)row([['IBS MONOFÁSICO',val(rtc.gMono.vIBSMono)],['CBS MONOFÁSICA',val(rtc.gMono.vCBSMono)],['IBS MONOFÁSICO POR RETENÇÃO',val(rtc.gMono.vIBSMonoReten)],['CBS MONOFÁSICA POR RETENÇÃO',val(rtc.gMono.vCBSMonoReten)]]);
  if(rtc.gTribSN)row([['VALOR DO IBS DO SIMPLES NACIONAL',val(rtc.gTribSN.vIBSSN)],['VALOR DA CBS DO SIMPLES NACIONAL',val(rtc.gTribSN.vCBSSN)]]);
  const tr=info.transp||{},carrier=tr.transporta||{},vol=list(tr.vol)[0]||{};
  section('TRANSPORTADOR / VOLUMES TRANSPORTADOS');
  const fretes={'0':'0 - Remetente (CIF)','1':'1 - Destinatário (FOB)','2':'2 - Terceiros','3':'3 - Próprio remetente','4':'4 - Próprio destinatário','9':'9 - Sem transporte'};
  row([['RAZÃO SOCIAL',carrier.xNome,220],['FRETE POR CONTA',fretes[tr.modFrete]||'',110],['CÓDIGO ANTT',tr.veicTransp?.RNTC,55],['PLACA / UF',[tr.veicTransp?.placa,tr.veicTransp?.UF].filter(Boolean).join('/'),55],['CNPJ / CPF',cnpj(carrier.CNPJ||carrier.CPF),115.28]],26);
  row([['ENDEREÇO',carrier.xEnder,295],['MUNICÍPIO',carrier.xMun,135],['UF',carrier.UF,25],['INSCRIÇÃO ESTADUAL',carrier.IE,100.28]]);
  row([['QUANTIDADE',vol.qVol,70],['ESPÉCIE',vol.esp,100],['MARCA',vol.marca,90],['NUMERAÇÃO',vol.nVol,90],['PESO BRUTO',vol.pesoB!==''?val(vol.pesoB,3):'',102.64],['PESO LÍQUIDO',vol.pesoL!==''?val(vol.pesoL,3):'',102.64]]);
  const columns=[['DESCRIÇÃO DO PRODUTO / SERVIÇO',145],['CST / CFOP',43],['QTD / UN',41],['VLR UNIT',48],['VLR TOTAL',48],['BASES DE CÁLCULO',70],['ALÍQUOTAS',80],['VALOR DOS TRIBUTOS',80.28]];
  const tableHeader=()=>{section('DADOS DOS PRODUTOS / SERVIÇOS');let x=M;for(const [label,w]of columns){rect(x,y,w,20);textBlock(label,x+2,y-4,w-4,5.6,true,2);x+=w;}y-=20;};
  tableHeader();
  const pairLines=(pairs,x,top,w,size=5.6)=>pairs.forEach(([a,b],i)=>{textBlock(a,x+2,top-5-i*14,w/2-4,size,false,2);textBlock(b,x+w/2+1,top-5-i*14,w/2-3,size,false,2);});
  for(const d of list(info.det)){
   const p=d.prod||{},im=d.imposto||{},icms=Object.values(im.ICMS||{})[0]||{},ipi=im.IPI?.IPITrib||{},is=im.IS||{},reform=im.IBSCBS,g=reform?.gIBSCBS,uf=g?.gIBSUF,mun=g?.gIBSMun,cbs=g?.gCBS;
   const description=[p.xProd,'Cód. '+(p.cProd||'')+' · NCM '+(p.NCM||''),reform?'CST IBS/CBS '+reform.CST+' · cClassTrib '+reform.cClassTrib+(reform.proposed?' (a conferir)':''):model.taxPending?'IBS/CBS: conferência pendente':'',p.cAtivSN?'Atividade Simples '+p.cAtivSN:''].filter(Boolean).join('\n');
   const descLines=wrap(description,139,6.8),h=Math.max(50,descLines.length*8.3+8);
   if(y-h<118){newPage();draw('NF-e '+docnum(model.number)+' / SÉRIE '+String(model.series).padStart(3,'0')+' - CONTINUAÇÃO',M,y,9,true);y-=18;tableHeader();}
   let x=M;for(const [,w]of columns){rect(x,y,w,h);x+=w;}
   textBlock(description,M+3,y-4,139,6.8);x=M+145;
   textBlock((icms.CSOSN?'CSOSN '+icms.CSOSN:icms.CST?'CST '+icms.CST:'A conferir')+'\nCFOP '+(p.CFOP||''),x+2,y-5,39,6);x+=43;
   textBlock(val(p.qCom,4)+'\n['+(p.uCom||'')+']',x+2,y-5,37,6.6);x+=41;draw(val(p.vUnCom,4),x+2,y-6,6.5);x+=48;draw(val(p.vProd),x+2,y-6,6.7);x+=48;
   textBlock('ICMS '+val(icms.vBC)+'\nIBS/CBS '+val(g?.vBC)+'\nIS '+val(is.vBCIS)+'\nIPI '+val(ipi.vBC),x+2,y-5,66,6);x+=70;
   const rate=r=>r==null||r===''?'':val(r,2)+'%';
   pairLines([['ICMS '+rate(icms.pICMS),'CBS '+rate(cbs?.gRed?.pAliqEfet??cbs?.pCBS)],['IBS UF '+rate(uf?.gRed?.pAliqEfet??uf?.pIBSUF),'IPI '+rate(ipi.pIPI)],['IBS MUN '+rate(mun?.gRed?.pAliqEfet??mun?.pIBSMun),'IS '+rate(is.pIS)]],x,y,80);x+=80;
   pairLines([['ICMS '+val(icms.vICMS),'CBS '+val(cbs?.vCBS)],['IBS UF '+val(uf?.vIBSUF),'IPI '+val(ipi.vIPI)],['IBS MUN '+val(mun?.vIBSMun),'IS '+val(is.vIS)]],x,y,80.28);y-=h;
  }
  let additional=info.infAdic?.infCpl||'';
  if(model.references?.length)additional+='\nNF-e de remessa referenciada: '+model.references.join('; ');
  if(model.taxPending)additional+='\nIBS/CBS e demais códigos tributários pendentes de conferência no assistente de emissão.';
  const extraLines=wrap(additional,W*.7-10,7),extraH=Math.max(65,extraLines.length*8.5+18);
  if(y-extraH<25){newPage();draw('NF-e '+docnum(model.number)+' - DADOS ADICIONAIS',M,y,9,true);y-=20;}
  section('DADOS ADICIONAIS');rect(M,y,W*.7,Math.min(extraH,y-23));rect(M+W*.7,y,W*.3,Math.min(extraH,y-23));draw('INFORMAÇÕES COMPLEMENTARES',M+3,y-3,5.4);draw('RESERVADO AO FISCO',M+W*.7+3,y-3,5.4);y-=14;
  for(const s of extraLines){if(y<32){newPage();draw('INFORMAÇÕES COMPLEMENTARES - CONTINUAÇÃO',M,y,8,true);y-=17;}draw(s,M+4,y,7);y-=8.5;}
  pdf.getPages().forEach((p,i)=>p.drawText(clean('OLV Fiscal RHCS | '+(model.draft?'Rascunho sem valor fiscal':'DANFE')+' | Folha '+(i+1)+'/'+pdf.getPageCount()),{x:M,y:10,size:6,font,color:black}));
  return pdf.save();
 };
}
