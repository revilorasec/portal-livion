import {AppError} from './domain.mjs';
import {digits,text,validCNPJ} from './rhcs-model.mjs';
import {rtcItem,rtcTotals,simplesActivity} from './fiscal-rtc.mjs';
export const NFE_NS='http://www.portalfiscal.inf.br/nfe';
export const NFSE_NS='http://www.sped.fazenda.gov.br/nfse';
export const HOMOLOGATION_NAME='NF-E EMITIDA EM AMBIENTE DE HOMOLOGACAO - SEM VALOR FISCAL';
export const xmlEscape=value=>String(value??'').replace(/[<>&"']/g,c=>({'<':'&lt;','>':'&gt;','&':'&amp;','"':'&quot;',"'":'&apos;'}[c]));
const tag=(name,value)=>'<'+name+'>'+xmlEscape(value)+'</'+name+'>';
const optional=(name,value)=>text(value)?tag(name,value):'';
const fail=message=>{throw new AppError(400,'FISCAL_VALIDATION',message);};
const field=(value,label,min,max)=>{const v=text(value).replace(/[\x00-\x1f]/g,' ');if(v.length<min||v.length>max)fail(label+': informe de '+min+' a '+max+' caracteres.');return v;};
const pattern=(value,regex,label)=>{const v=text(value);if(!regex.test(v))fail(label+' inválido.');return v;};
export function decimal(value,scale=2){
  const str=String(value??0).replace(',','.');if(!/^\d{1,13}(?:\.\d{1,10})?$/.test(str))fail('Valor decimal inválido.');
  const [whole,fraction='']=str.split('.');const number=BigInt(whole)*10n**BigInt(scale)+BigInt(fraction.slice(0,scale).padEnd(scale,'0'))+(Number(fraction[scale]||0)>=5?1n:0n);
  const s=number.toString().padStart(scale+1,'0');return scale?s.slice(0,-scale)+'.'+s.slice(-scale):s;
}
const scaled=(value,scale)=>BigInt(decimal(value,scale).replace('.',''));
export const itemCents=i=>(scaled(i.quantidade,4)*scaled(i.vlr_unit,10)+500000000000n)/1000000000000n;
export function accessKey({cnpj,serie,number,cnf,issuedAt,state='31',model='55'}){
  const ym=issuedAt.slice(2,7).replace('-','');const base=state+ym+digits(cnpj)+model+String(serie).padStart(3,'0')+String(number).padStart(9,'0')+'1'+String(cnf).padStart(8,'0');
  if(!/^\d{43}$/.test(base))fail('Identificação da NF-e inválida.');let sum=0,weight=2;for(let i=42;i>=0;i--){sum+=Number(base[i])*weight;weight=weight===9?2:weight+1;}const mod=sum%11,dv=mod===0||mod===1?0:11-mod;return base+dv;
}
export function companyFiscal(row){
  const cnpj=digits(row.cnpj),crt=String(row.crt||'').match(/^[1-4]/)?.[0];
  if(!validCNPJ(cnpj)||crt!=='1')fail('O emissor RHCS exige CNPJ válido e regime Simples Nacional (CRT 1).');
  return {cnpj,crt,name:field(row.razao||row.nome,'Razão social',2,60),fantasy:text(row.nome).slice(0,60),ie:pattern(digits(row.ie),/^\d{2,14}$/,'Inscrição estadual'),
    address:field(row.enderemi,'Endereço da empresa',2,60),number:text(row.numero_end||row.numero||'0'),district:field(row.bairroemi,'Bairro da empresa',2,60),
    municipality:pattern(row.codmun,/^\d{7}$/,'Código IBGE da empresa'),city:field(row.cidade,'Município da empresa',2,60),uf:pattern(row.estado,/^[A-Z]{2}$/,'UF da empresa'),
    zip:pattern(digits(row.cep),/^\d{8}$/,'CEP da empresa'),phone:digits(row.tel),email:text(row.email)};
}
function nfeAddress(dest){
  return tag('xLgr',field(dest.endereco,'Endereço do destinatário',2,60))+tag('nro',field(dest.numero_end||dest.numero||'S/N','Número do endereço',1,60))+
    optional('xCpl',text(dest.complemento).slice(0,60))+tag('xBairro',field(dest.bairro,'Bairro do destinatário',2,60))+
    tag('cMun',pattern(dest.codmun,/^\d{7}$/,'Código IBGE do destinatário'))+tag('xMun',field(dest.cidade,'Município do destinatário',2,60))+
    tag('UF',pattern(dest.uf,/^[A-Z]{2}$/,'UF do destinatário'))+tag('CEP',pattern(digits(dest.cep),/^\d{8}$/,'CEP do destinatário'))+tag('cPais','1058')+tag('xPais','BRASIL')+optional('fone',digits(dest.fone));
}
export function buildNFe({payload,issuer,number,series,environment,cnf,issuedAt,tax}){
  const e=companyFiscal(issuer),d=payload.dest||{},env=String(environment);if(!['1','2'].includes(env))fail('Ambiente fiscal inválido.');
  if(!Number.isInteger(Number(series))||Number(series)<0||Number(series)>889||!Number.isSafeInteger(Number(number))||Number(number)<1||Number(number)>999999999)fail('Número ou série da NF-e inválido.');
  const document=digits(d.cnpj),isCNPJ=document.length===14;if(isCNPJ?!validCNPJ(document):!/^\d{11}$/.test(document))fail('CPF/CNPJ do destinatário inválido.');
  const uf=pattern(d.uf,/^[A-Z]{2}$/,'UF do destinatário'),cfop=pattern(payload.cfop,/^[56]\d{3}$/,'CFOP de saída');if((uf===e.uf)!==(cfop[0]==='5'))fail('O CFOP não corresponde à UF do destinatário.');
  if(!Array.isArray(payload.itens)||!payload.itens.length||payload.itens.length>990)fail('Inclua de 1 a 990 itens na NF-e.');
  const profile=tax||payload.fiscal;if(!profile)fail('Revise o perfil tributário desta operação antes de emitir.');
  const csosn=pattern(profile.csosn,/^(102|103|300|400|500)$/,'CSOSN'),pisCst=pattern(profile.pisCst,/^(01|02|04|05|06|07|08|09|49|50|51|52|53|54|55|56|60|61|62|63|64|65|66|67|70|71|72|73|74|75|98|99)$/,'CST do PIS'),cofinsCst=pattern(profile.cofinsCst,/^(01|02|04|05|06|07|08|09|49|50|51|52|53|54|55|56|60|61|62|63|64|65|66|67|70|71|72|73|74|75|98|99)$/,'CST da COFINS');
  const rtc=[];let total=0n,totalPis=0n,totalCofins=0n;const products=payload.itens.map((i,index)=>{
    if(Number(i.quantidade)<=0||Number(i.vlr_unit)<0)fail('Quantidade e preço inválidos no item '+(index+1));
    const cents=itemCents(i);total+=cents;const money=(cents/100n).toString()+'.'+(cents%100n).toString().padStart(2,'0');
    const quantity=decimal(i.quantidade,4),unit=decimal(i.vlr_unit,10),origin=pattern(i.origem||'0',/^[0-8]$/,'Origem do produto');
    if(Number(quantity)!==Number(i.quantidade)||Number(unit)!==Number(i.vlr_unit))fail('Use até quatro casas decimais na quantidade e dez no valor unitário do item '+(index+1)+'.');
    const federal=(name,cst,rate)=>{const aliquot=scaled(rate||0,4),value=(cents*aliquot+500000n)/1000000n;const v=(value/100n)+'.'+(value%100n).toString().padStart(2,'0');if(name==='PIS')totalPis+=value;else totalCofins+=value;
      if(['04','05','06','07','08','09'].includes(cst))return '<'+name+'><'+name+'NT>'+tag('CST',cst)+'</'+name+'NT></'+name+'>';
      const group=['01','02'].includes(cst)?name+'Aliq':name+'Outr';return '<'+name+'><'+group+'>'+tag('CST',cst)+tag('vBC',money)+tag('p'+(name==='PIS'?'PIS':'COFINS'),decimal(rate||0,4))+tag('v'+name,v)+'</'+group+'></'+name+'>';};
    const prod=tag('cProd',field(i.codigo||String(index+1),'Código do produto',1,60))+tag('cEAN','SEM GTIN')+tag('xProd',field(i.descricao,'Descrição do produto',2,120))+
      tag('NCM',pattern(i.ncm,/^\d{8}$/,'NCM'))+(i.cest?tag('CEST',pattern(i.cest,/^\d{7}$/,'CEST')):'')+tag('CFOP',cfop)+tag('uCom',field(i.unidade||'UN','Unidade',1,6))+
      tag('qCom',quantity)+tag('vUnCom',unit)+tag('vProd',money)+tag('cEANTrib','SEM GTIN')+tag('uTrib',i.unidade||'UN')+tag('qTrib',quantity)+tag('vUnTrib',unit)+tag('indTot','1')+optional('cAtivSN',simplesActivity(profile,index,{issuedAt,crt:e.crt}));
    const icms=csosn==='500'?'<ICMSSN500>'+tag('orig',origin)+tag('CSOSN',csosn)+'</ICMSSN500>':'<ICMSSN102>'+tag('orig',origin)+tag('CSOSN',csosn)+'</ICMSSN102>';
    const ipi=profile.ipiCst?'<IPI>'+tag('cEnq',profile.ipiEnq||'999')+'<IPINT>'+tag('CST',pattern(profile.ipiCst,/^(01|02|03|04|05|51|52|53|54|55)$/,'CST do IPI'))+'</IPINT></IPI>':'';
    const reform=rtcItem(profile,payload,i,index,cents,{issuedAt,crt:e.crt});rtc.push(reform);
    return '<det nItem="'+(index+1)+'"><prod>'+prod+'</prod><imposto><ICMS>'+icms+'</ICMS>'+ipi+federal('PIS',pisCst,profile.pisRate)+federal('COFINS',cofinsCst,profile.cofinsRate)+reform.xml+'</imposto></det>';
  }).join('');
  const money=value=>(value/100n)+'.'+(value%100n).toString().padStart(2,'0'),key=accessKey({cnpj:e.cnpj,serie:series,number,cnf,issuedAt,state:'31'}),references=payload.referencias||[];
  if(references.some(k=>!/^\d{44}$/.test(k)))fail('Chave de referência inválida.');
  if(['5916','6916'].includes(cfop)&&!references.length)fail('O retorno para conserto precisa da chave da NF-e de remessa referenciada. Confira a nota de origem.');
  const ide=tag('cUF','31')+tag('cNF',String(cnf).padStart(8,'0'))+tag('natOp',field(payload.natureza,'Natureza',2,60))+tag('mod','55')+tag('serie',Number(series))+tag('nNF',number)+tag('dhEmi',issuedAt)+
    tag('tpNF','1')+tag('idDest',e.uf===uf?'1':'2')+tag('cMunFG',e.municipality)+tag('tpImp','1')+tag('tpEmis','1')+tag('cDV',key.at(-1))+tag('tpAmb',env)+
    tag('finNFe',payload.finalidade||profile.finalidade||'1')+tag('indFinal',profile.indFinal??'1')+tag('indPres',profile.indPres??'1')+tag('procEmi','0')+tag('verProc','OLV-RHCS-0.3')+references.map(k=>'<NFref>'+tag('refNFe',k)+'</NFref>').join('');
  const emit=tag('CNPJ',e.cnpj)+tag('xNome',e.name)+optional('xFant',e.fantasy)+'<enderEmit>'+nfeAddress({endereco:e.address,numero:e.number,bairro:e.district,codmun:e.municipality,cidade:e.city,uf:e.uf,cep:e.zip,fone:e.phone})+'</enderEmit>'+tag('IE',e.ie)+tag('CRT',e.crt)+(profile.rtc?.regularConfirmed===true&&issuedAt.slice(0,4)>='2027'&&rtc.some(i=>i.cst==='000')?tag('tpRegimeIBSCBS','1'):'');
  const ie=digits(d.ie),dest=tag(isCNPJ?'CNPJ':'CPF',document)+tag('xNome',env==='2'?HOMOLOGATION_NAME:field(d.nome,'Destinatário',2,60))+'<enderDest>'+nfeAddress(d)+'</enderDest>'+tag('indIEDest',ie?'1':'9')+optional('IE',ie)+optional('email',d.email);
  const totals=['vBC','vICMS','vICMSDeson','vFCP','vBCST','vST','vFCPST','vFCPSTRet'].map(n=>tag(n,'0.00')).join('')+tag('vProd',money(total))+['vFrete','vSeg','vDesc','vII','vIPI','vIPIDevol'].map(n=>tag(n,'0.00')).join('')+tag('vPIS',money(totalPis))+tag('vCOFINS',money(totalCofins))+tag('vOutro','0.00')+tag('vNF',money(total));
  const tr=payload.transp||{},freight=pattern(tr.modfrete||'9',/^[0-49]$/,'Modalidade do frete'),carrier=digits(tr.cnpj),v=payload.volumes||{};
  const weight=value=>{const n=Number(String(value).replace(',','.'));if(!Number.isFinite(n)||n<0)fail('Peso inválido.');return decimal(n.toFixed(3),3);};
  const volumes=Number(v.qvol)>0?'<vol>'+tag('qVol',pattern(String(v.qvol),/^\d{1,15}$/,'Quantidade de volumes'))+optional('esp',v.especie)+optional('marca',v.marca)+(v.peso_l?tag('pesoL',weight(v.peso_l)):'')+(v.peso_b?tag('pesoB',weight(v.peso_b)):'')+'</vol>':'';
  const transp=tag('modFrete',freight)+(carrier?'<transporta>'+tag(carrier.length===14?'CNPJ':'CPF',carrier)+optional('xNome',tr.nome)+optional('IE',digits(tr.ie))+optional('xEnder',tr.endereco)+optional('xMun',tr.cidade)+optional('UF',tr.uf)+'</transporta>':'')+volumes;
  const noPayment=payload.type!=='VENDA'||profile.paymentCode==='90',payment='<pag><detPag>'+tag('tPag',noPayment?'90':profile.paymentCode||'01')+tag('vPag',noPayment?'0.00':money(total))+'</detPag></pag>';
  const xml='<?xml version="1.0" encoding="UTF-8"?><NFe xmlns="'+NFE_NS+'"><infNFe versao="4.00" Id="NFe'+key+'"><ide>'+ide+'</ide><emit>'+emit+'</emit><dest>'+dest+'</dest>'+products+'<total><ICMSTot>'+totals+'</ICMSTot>'+rtcTotals(rtc)+'</total><transp>'+transp+'</transp>'+payment+(payload.infcpl?'<infAdic>'+tag('infCpl',text(payload.infcpl).slice(0,5000))+'</infAdic>':'')+'</infNFe></NFe>';
  return {xml,key,total:money(total),number,series:String(series),environment:env};
}
export function buildDPS({payload,issuer,number,series,environment,issuedAt,schemaVersion=Number(environment)===2?'1.02':'1.01'}){
  const cnpj=digits(issuer.cnpj),municipality=pattern(issuer.codmun,/^\d{7}$/,'Município do prestador'),env=String(environment),hml=env==='2'&&schemaVersion!=='1.00';
  if(!['1.00','1.01','1.02'].includes(schemaVersion))fail('Versão da DPS inválida.');
  if(!validCNPJ(cnpj)||!['1','2'].includes(env))fail('Emitente ou ambiente da DPS inválido.');
  const serie=pattern(String(series),/^\d{1,5}$/,'Série da DPS');if(Number(serie)<1||Number(serie)>49999)fail('Use uma série de DPS própria da integração (1 a 49999).');
  const num=pattern(String(number),/^[1-9]\d{0,14}$/,'Número da DPS'),id='DPS'+municipality+'2'+cnpj+serie.padStart(5,'0')+num.padStart(15,'0');
  const document=digits(payload.documento),destName=field(payload.destinatario,'Tomador do serviço',2,150);if(![11,14].includes(document.length)||document.length===14&&!validCNPJ(document))fail('CPF/CNPJ do tomador inválido.');
  if(document===cnpj)fail('O tomador do serviço deve ser diferente da RH Comércio.');
  const code=pattern(digits(payload.codigoServico),/^\d{6}$/,'Código de tributação nacional do serviço'),nbs=payload.nbs?pattern(digits(payload.nbs),/^\d{9}$/,'NBS'):'';
  if(Number(payload.valor)<=0)fail('Valor do serviço inválido.');
  const competencia=payload.competencia||issuedAt.slice(0,10);pattern(competencia,/^\d{4}-\d{2}-\d{2}$/,'Competência');
  const reg=payload.regimeApuracao||'1',ret=payload.retencaoISS||'1';pattern(reg,/^[1-3]$/,'Regime de apuração do Simples');pattern(ret,/^[1-3]$/,'Retenção do ISS');
  const prest=tag('CNPJ',cnpj)+optional('fone',digits(issuer.tel))+optional('email',issuer.email)+'<regTrib>'+tag('opSimpNac','3')+tag('regApTribSN',reg)+tag('regEspTrib','0')+'</regTrib>';
  let address='';if(payload.cep||payload.codmun||payload.endereco){address='<end><endNac>'+tag('cMun',pattern(payload.codmun,/^\d{7}$/,'Município do tomador'))+tag('CEP',pattern(digits(payload.cep),/^\d{8}$/,'CEP do tomador'))+'</endNac>'+tag('xLgr',field(payload.endereco,'Endereço do tomador',2,255))+tag('nro',payload.numero||'S/N')+tag('xBairro',field(payload.bairro,'Bairro do tomador',2,60))+'</end>';}
  const toma=tag(document.length===14?'CNPJ':'CPF',document)+tag('xNome',destName)+address;
  const serviceCode=tag('cTribNac',code)+(hml?optional('cNBS',nbs):'')+tag('xDescServ',field(payload.descricao,'Descrição do serviço',1,2000))+(!hml?optional('cNBS',nbs):'');
  const trib=tag('tribISSQN','1')+tag('tpRetISSQN',ret)+(reg!=='1'||ret!=='1'?tag('pAliq',decimal(payload.aliquotaISS,2)):'');
  if(payload.percentualSimples==null||payload.percentualSimples==='')fail('Informe o percentual aproximado de tributos do Simples Nacional para este serviço.');
  const totalTrib=tag('pTotTribSN',decimal(payload.percentualSimples,2));
  const info=tag('tpAmb',env)+tag('dhEmi',issuedAt)+tag('verAplic','OLV-RHCS-0.3')+tag('serie',serie)+tag('nDPS',num)+tag('dCompet',competencia)+tag('tpEmit','1')+(hml?tag('finNFSe','0'):'')+tag('cLocEmi',municipality)+
    '<prest>'+prest+'</prest><toma>'+toma+'</toma>'+(hml?tag('indDest','0'):'')+'<serv><locPrest>'+tag('cLocPrestacao',payload.municipioPrestacao||municipality)+'</locPrest><cServ>'+serviceCode+'</cServ></serv><valores><vServPrest>'+tag('vServ',decimal(payload.valor,2))+'</vServPrest><trib><tribMun>'+trib+'</tribMun><totTrib>'+totalTrib+'</totTrib></trib></valores>';
  return {xml:'<?xml version="1.0" encoding="UTF-8"?><DPS xmlns="'+NFSE_NS+'" versao="'+schemaVersion+'"><infDPS Id="'+id+'">'+info+'</infDPS></DPS>',key:id,total:decimal(payload.valor,2),number,series:serie,environment:env};
}
export function signFiscalXML(SignedXml,xml,certificate,target){
  if(!['infNFe','infDPS','infEvento','infPedReg'].includes(target)||/<!DOCTYPE|<!ENTITY/i.test(xml))fail('Documento de assinatura inválido.');
  const signer=new SignedXml({privateKey:certificate.privateKeyPem,publicCert:certificate.certPem,idAttribute:'Id',
    signatureAlgorithm:'http://www.w3.org/2000/09/xmldsig#rsa-sha1',canonicalizationAlgorithm:'http://www.w3.org/TR/2001/REC-xml-c14n-20010315',
    getKeyInfoContent:()=>'<X509Data><X509Certificate>'+certificate.certPem.replace(/-----[^-]+-----|\s+/g,'')+'</X509Certificate></X509Data>'});
  signer.addReference({xpath:"//*[local-name()='"+target+"']",transforms:['http://www.w3.org/2000/09/xmldsig#enveloped-signature','http://www.w3.org/TR/2001/REC-xml-c14n-20010315'],digestAlgorithm:'http://www.w3.org/2000/09/xmldsig#sha1'});
  signer.computeSignature(xml,{location:{reference:"//*[local-name()='"+target+"']",action:'after'}});return signer.getSignedXml();
}
