import {findXML}from'./fiscal-wire.mjs';
import {createNFeDANFE} from './nfe-danfe.mjs';
import {AppError} from './domain.mjs';
export function createFiscalPDF({PDFDocument,StandardFonts,rgb},bwip,parseXML){
 const danfe=createNFeDANFE({PDFDocument,StandardFonts,rgb},bwip);
 return async doc=>{
  if(doc.kind==='NFE'){
   const response=parseXML(doc.response_xml||'<root/>'),info=findXML(response,'infNFe')||findXML(parseXML(doc.signed_xml||'<root/>'),'infNFe');
   if(!info)throw new AppError(409,'PDF_XML','O XML completo da NF-e não está disponível para gerar o DANFE.');
   return danfe({info,draft:!['AUTORIZADO','CANCELADO'].includes(doc.status),status:doc.status,environment:doc.environment,number:doc.number,series:doc.series,key:doc.authorized_key||doc.access_key||String(info['@_Id']||'').replace(/^NFe/,''),protocol:doc.protocol,references:(info.ide?.NFref?Array.isArray(info.ide.NFref)?info.ide.NFref:[info.ide.NFref]:[]).map(r=>r.refNFe).filter(Boolean)});
  }
  const pdf=await PDFDocument.create(),font=await pdf.embedFont(StandardFonts.Helvetica),bold=await pdf.embedFont(StandardFonts.HelveticaBold),black=rgb(.08,.08,.08),gray=rgb(.45,.45,.45);
  const isNFe=doc.kind==='NFE',authorized=['AUTORIZADO','CANCELADO'].includes(doc.status),hml=Number(doc.environment)===2,key=doc.authorized_key||doc.access_key||'';
  const clean=value=>String(value??'').normalize('NFC').replace(/[–—]/g,'-').replace(/[^\x20-\x7e\u00a0-\u00ff]/g,' ');
  const xml=parseXML(doc.response_xml||doc.signed_xml||'<root/>'),info=isNFe?findXML(xml,'infNFe'):findXML(xml,'infNFSe'),dps=isNFe?null:findXML(xml,'infDPS');
  const payload=doc.payload.payload,issuer=doc.payload.issuer,title=isNFe?'DANFE':'DANFSe';pdf.setTitle(title+' - '+doc.number+(hml?' - HOMOLOGACAO':''));pdf.setAuthor('OLV Fiscal RHCS');
  let page,y;const lines=(value,max=90)=>{const result=[];let line='';for(const word of clean(value).split(/\s+/)){if((line+' '+word).length>max&&line){result.push(line);line=word;}else line+=(line?' ':'')+word;}if(line)result.push(line);return result;};
  const draw=(value,x,top,size=9,strong=false)=>page.drawText(clean(value),{x,y:top,size,font:strong?bold:font,color:black});
  const border=(x,top,w,h)=>page.drawRectangle({x,y:top-h,width:w,height:h,borderColor:gray,borderWidth:.45});
  const field=(label,value,x,top,w,h=32)=>{border(x,top,w,h);draw(label.toUpperCase(),x+4,top-10,6);const s=clean(value);draw(s.length>Math.floor(w/4.2)?s.slice(0,Math.floor(w/4.2)):s,x+4,top-24,8.3);};
  const warn=()=>{if(hml||!authorized||doc.status==='CANCELADO'){const text=doc.status==='CANCELADO'?'DOCUMENTO CANCELADO':hml?'HOMOLOGACAO - SEM VALOR FISCAL':'PREVIA SEM AUTORIZACAO - SEM VALOR FISCAL';page.drawText(text,{x:24,y:810,size:12,font:bold,color:rgb(.75,.1,.1)});}};
  const newPage=()=>{page=pdf.addPage([595.28,841.89]);warn();y=790;};
  newPage();
  const emitter=info?.emit||issuer,recipient=isNFe?info?.dest:dps?.toma;
  border(20,y,555,48);draw(isNFe?'RECEBEMOS OS PRODUTOS E/OU SERVICOS CONSTANTES DA NF-E INDICADA AO LADO.':'DOCUMENTO AUXILIAR DA NOTA FISCAL DE SERVICOS ELETRONICA',25,y-13,7);
  const printedNumber=isNFe?String(doc.number).padStart(9,'0'):doc.protocol||doc.number;
  draw('DATA DO RECEBIMENTO: ____/____/________    IDENTIFICACAO E ASSINATURA DO RECEBEDOR',25,y-35,7);draw('N. '+printedNumber+'  SERIE '+doc.series,413,y-35,9,true);y-=55;
  border(20,y,200,113);draw(emitter.xNome||issuer.razao||issuer.nome,25,y-18,10,true);
  lines([issuer.enderemi,issuer.numero_end||'0',issuer.bairroemi,issuer.cidade,issuer.estado,issuer.cep].filter(Boolean).join(' - '),38).slice(0,3).forEach((s,i)=>draw(s,25,y-35-i*12,8));draw('CNPJ: '+(emitter.CNPJ||issuer.cnpj),25,y-88,9);draw('IE: '+(emitter.IE||issuer.ie||'')+'  FONE: '+(issuer.tel||''),25,y-103,8);
  border(220,y,88,113);draw(title,232,y-22,isNFe?18:16,true);lines(isNFe?'DOCUMENTO AUXILIAR DA NOTA FISCAL ELETRONICA':'NOTA FISCAL DE SERVICO ELETRONICA',15).forEach((s,i)=>draw(s,225,y-39-i*10,6));draw(isNFe?'SAIDA: 1':'N. '+printedNumber,225,y-82,isNFe?9:7);draw((isNFe?'SERIE ':'DPS SERIE ')+doc.series,225,y-100,isNFe?10:9,true);
  border(308,y,267,113);if(key){const barcode=await bwip.toBuffer({bcid:'code128',text:key,scale:2,height:10,includetext:false});const img=await pdf.embedPng(barcode);page.drawImage(img,{x:319,y:y-49,width:245,height:38});draw('CHAVE DE ACESSO',315,y-61,6);draw(key,315,y-75,isNFe?8.6:7.4);}
  draw('PROTOCOLO / NUMERO AUTORIZADO',315,y-90,6);draw(doc.protocol||'SEM AUTORIZACAO',315,y-105,9,true);y-=120;
  field('Natureza da operacao',isNFe?info?.ide?.natOp||payload.natureza:'PRESTACAO DE SERVICOS',20,y,555);y-=32;
  if(isNFe){field('Codigo de regime tributario',String(emitter.CRT||issuer.crt||'1')+' - Simples Nacional',20,y,277);field('Regime de apuracao IBS/CBS',emitter.tpRegimeIBSCBS||'Nao informado no XML',297,y,278);y-=32;}y-=15;
  draw(isNFe?'DESTINATARIO / REMETENTE':'TOMADOR DO SERVICO',20,y,8,true);y-=6;
  field('Nome / Razao social',recipient?.xNome||payload.dest?.nome||payload.destinatario,20,y,370);field('CNPJ / CPF',recipient?.CNPJ||recipient?.CPF||payload.dest?.cnpj||payload.documento,390,y,185);y-=32;
  const address=isNFe?recipient?.enderDest:null;
  field('Endereco',[address?.xLgr||payload.dest?.endereco||payload.endereco,address?.nro||payload.dest?.numero_end||payload.numero].filter(Boolean).join(', '),20,y,370);field('Bairro',address?.xBairro||payload.dest?.bairro||payload.bairro||'',390,y,185);y-=32;
  field('Municipio / UF',[address?.xMun||payload.dest?.cidade||payload.codmun,address?.UF||payload.dest?.uf].filter(Boolean).join(' / '),20,y,250);field('CEP',address?.CEP||payload.dest?.cep||payload.cep,270,y,120);field('Data de emissao',(info?.ide?.dhEmi||dps?.dhEmi||doc.issued_at||doc.created_at||'').slice(0,19).replace('T',' '),390,y,185);y-=47;
  if(isNFe){
   draw('CALCULO DO IMPOSTO',20,y,8,true);y-=6;const totals=info?.total?.ICMSTot||{};
   const taxFields=[['Base ICMS',totals.vBC],['Valor ICMS',totals.vICMS],['Base ICMS ST',totals.vBCST],['Valor ICMS ST',totals.vST],['Total produtos',totals.vProd]];
   taxFields.forEach(([label,v],i)=>field(label,'R$ '+Number(v||0).toFixed(2),20+i*111,y,111));y-=32;
   [['Frete',totals.vFrete],['Seguro',totals.vSeg],['Desconto',totals.vDesc],['IPI',totals.vIPI],['Total NF-e',totals.vNF]].forEach(([label,v],i)=>field(label,'R$ '+Number(v||0).toFixed(2).replace('.',','),20+i*111,y,111));y-=47;
   const detailsRTC=Array.isArray(info?.det)?info.det:info?.det?[info.det]:[],hasRTC=detailsRTC.some(d=>d.imposto?.IBSCBS),rtcTotals=info?.total?.IBSCBSTot||{},nonIncidence=hasRTC&&detailsRTC.every(d=>d.imposto?.IBSCBS?.CST==='410');
   draw('TOTAL IBS / CBS / IS',20,y,8,true);y-=6;
   [['Base IBS/CBS',rtcTotals.vBCIBSCBS],['Valor IBS',rtcTotals.gIBS?.vIBS],['Valor CBS',rtcTotals.gCBS?.vCBS],['Valor IS',info?.total?.ISTot?.vIS],['FCP',totals.vFCP]].forEach(([label,v],i)=>field(label,v!=null?'R$ '+Number(v).toFixed(2).replace('.',','):nonIncidence&&i<3?'Nao incidencia':'-',20+i*111,y,111));y-=47;
   draw('TRANSPORTADOR / VOLUMES',20,y,8,true);y-=6;field('Transportadora',info?.transp?.transporta?.xNome||'',20,y,370);field('Modalidade do frete',info?.transp?.modFrete||'9',390,y,185);y-=47;
   const columns=[['COD.',30],['DESCRICAO',135],['NCM',42],['CSOSN',28],['CFOP',30],['UN.',18],['QTD.',40],['V. UNIT.',47],['V. TOTAL',47],['BC ICMS',34],['V. ICMS',34],['V. IPI',30],['% ICMS',20],['% IPI',20]],factor=1;
   const tableHeader=()=>{let x=20;for(const [label,width]of columns){const w=width*factor;border(x,y,w,22);draw(label,x+3,y-14,6,true);x+=w;}y-=22;};
   draw('DADOS DOS PRODUTOS / SERVICOS',20,y,8,true);y-=6;tableHeader();const details=Array.isArray(info?.det)?info.det:info?.det?[info.det]:[];
   for(const detail of details){const p=detail.prod,icms=Object.values(detail.imposto?.ICMS||{})[0]||{},ipi=detail.imposto?.IPI?.IPITrib||{},reform=detail.imposto?.IBSCBS,descriptions=lines(p.xProd,32),height=Math.max(26,descriptions.length*10+9);if(y-height-(reform?32:0)<70){newPage();draw(title+' - CONTINUACAO | N. '+doc.number+' / '+doc.series,20,y,11,true);y-=20;tableHeader();}
    const money=value=>Number(value||0).toFixed(2).replace('.',',');const values=[p.cProd,descriptions,p.NCM,icms.CSOSN||icms.CST||'',p.CFOP,p.uCom,String(p.qCom).replace('.',','),Number(p.vUnCom).toFixed(4).replace('.',','),money(p.vProd),money(icms.vBC),money(icms.vICMS),money(ipi.vIPI),money(icms.pICMS),money(ipi.pIPI)];let x=20;
    columns.forEach(([,width],i)=>{const w=width*factor;border(x,y,w,height);if(i===1)descriptions.forEach((s,k)=>draw(s,x+3,y-13-k*10,7));else{let size=6.5;while(size>4.5&&font.widthOfTextAtSize(clean(values[i]),size)>w-5)size-=.25;draw(values[i],x+2,y-15,size);}x+=w;});y-=height;
    if(reform){const g=reform.gIBSCBS,empty='-',fields=[['CST IBS/CBS',reform.CST],['cClassTrib',reform.cClassTrib],['BC IBS/CBS',g?money(g.vBC):empty],['IBS UF %',g?.gIBSUF?.pIBSUF??empty],['IBS mun. %',g?.gIBSMun?.pIBSMun??empty],['V. IBS',g?money(g.vIBS):empty],['CBS %',g?.gCBS?.pCBS??empty],['V. CBS',g?money(g.gCBS?.vCBS):empty]];fields.forEach(([label,v],i)=>field(label,v,20+i*69.375,y,69.375,30));y-=30;}
   }
   y-=12;if(y<120)newPage();draw('DADOS ADICIONAIS',20,y,8,true);y-=14;for(const line of lines(info?.infAdic?.infCpl||payload.infcpl||'',110)){if(y<55)newPage();draw(line,24,y,8);y-=11;}
  }else{
   draw('DISCRIMINACAO DO SERVICO',20,y,8,true);y-=15;const service=dps?.serv?.cServ||{};
   for(const line of lines(service.xDescServ||payload.descricao,105)){if(y<100)newPage();draw(line,24,y,9);y-=13;}
   y-=12;field('Codigo de tributacao nacional',service.cTribNac||payload.codigoServico,20,y,277);field('NBS',service.cNBS||payload.nbs,297,y,278);y-=40;
   field('Valor do servico','R$ '+Number(dps?.valores?.vServPrest?.vServ||payload.valor).toFixed(2),20,y,277);field('ISSQN',findXML(xml,'vISSQN')||'Conforme XML autorizado',297,y,278);y-=45;
   for(const line of lines('Consulta de autenticidade: https://www.nfse.gov.br/ConsultaPublica/ - informe a chave de acesso acima.',105)){draw(line,24,y,8);y-=12;}
  }
  if(hml||!authorized){if(y<75)newPage();draw(hml?'DOCUMENTO DE TESTE - SEM VALOR FISCAL':'DOCUMENTO AINDA SEM AUTORIZACAO FISCAL',24,Math.max(60,y-20),10,true);}
  const pages=pdf.getPages();pages.forEach((p,i)=>p.drawText('OLV Fiscal RHCS | '+title+' | Pagina '+(i+1)+' de '+pages.length,{x:20,y:25,size:7,font,color:gray}));return pdf.save();
 };
}
