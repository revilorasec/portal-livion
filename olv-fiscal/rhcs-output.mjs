import { certificateValue } from './rhcs-certificate.mjs';
import { AppError } from './domain.mjs';
export function createDraftPDF({PDFDocument,StandardFonts,rgb}){
  return async draft=>{
    const pdf=await PDFDocument.create(),font=await pdf.embedFont(StandardFonts.Helvetica),bold=await pdf.embedFont(StandardFonts.HelveticaBold);
    pdf.setTitle('OLV Fiscal RHCS - Rascunho sem valor fiscal');pdf.setSubject('Homologação');
    let page,y,pageNumber=0;
    const clean=value=>String(value??'').normalize('NFC').replace(/[^\x20-\x7e\u00a0-\u00ff]/g,' ');
    const line=(value,{size=10,strong=false,color=rgb(.12,.16,.22)}={})=>{
      if(y<65)nextPage();page.drawText(clean(value),{x:36,y,size,font:strong?bold:font,color});y-=size+8;
    };
    const wrapped=(value,width=95)=>{const words=clean(value).split(/\s+/);let current='';for(const word of words){if((current+' '+word).length>width){line(current);current=word;}else current+=(current?' ':'')+word;}if(current)line(current);};
    const nextPage=()=>{page=pdf.addPage([595.28,841.89]);y=800;pageNumber++;
      line('OLV FISCAL RHCS',{size:18,strong:true,color:rgb(.06,.26,.56)});
      line('RASCUNHO DE HOMOLOGACAO - SEM VALOR FISCAL',{size:12,strong:true,color:rgb(.7,.15,.12)});
      page.drawText('Pagina '+pageNumber,{x:36,y:30,size:9,font});y-=8;
    };
    nextPage();line('Identificacao: '+draft.label+' | Numero de teste: '+draft.nnf+' | Serie: 999',{strong:true});
    line('Operacao: '+draft.natureza+' | CFOP: '+draft.cfop);
    line('Destinatario: '+draft.dest.nome,{strong:true});line('CPF/CNPJ: '+(draft.dest.cnpj||'')+' | IE: '+(draft.dest.ie||''));
    wrapped([draft.dest.endereco,draft.dest.numero||draft.dest.numero_end,draft.dest.bairro,draft.dest.cidade,draft.dest.uf].filter(Boolean).join(' - '));y-=10;
    line('ITENS',{strong:true,size:12});let total=0;
    for(const [index,item]of draft.itens.entries()){
      wrapped((index+1)+'. '+(item.codigo||'')+' - '+item.descricao);
      line('Qtd: '+item.quantidade+' '+item.unidade+' | Unitario: R$ '+Number(item.vlr_unit).toFixed(4)+' | Total: R$ '+Number(item.vlr_total).toFixed(2));
      line('NCM: '+item.ncm+' | CFOP: '+item.cfop,{size:9});total+=item.vlr_total;
    }
    y-=10;line('TOTAL: R$ '+total.toFixed(2),{size:14,strong:true});
    if(draft.referencias?.length){line('NOTAS REFERENCIADAS',{strong:true});draft.referencias.forEach(key=>line(key,{size:9}));}
    if(draft.infcpl){line('INFORMACOES COMPLEMENTARES',{strong:true});wrapped(draft.infcpl);}
    line('Este documento nao substitui NF-e, DANFE ou autorizacao da SEFAZ.',{size:9,strong:true});
    return pdf.save();
  };
}
// Fixed MG test endpoint. Neither request input nor saved company settings can select production.
export function createSefazStatus({parseXML,createClient,fetcher=fetch}){
  return async repo=>{
    const cert=await certificateValue(repo),client=createClient({cert:cert.chainPem,key:cert.privateKeyPem,http2:false});
    try{
      const namespace='http://www.portalfiscal.inf.br/nfe/wsdl/NFeStatusServico4';
      const payload='<?xml version="1.0" encoding="UTF-8"?><soap12:Envelope xmlns:soap12="http://www.w3.org/2003/05/soap-envelope"><soap12:Body><nfeDadosMsg xmlns="'+namespace+'"><consStatServ xmlns="http://www.portalfiscal.inf.br/nfe" versao="4.00"><tpAmb>2</tpAmb><cUF>31</cUF><xServ>STATUS</xServ></consStatServ></nfeDadosMsg></soap12:Body></soap12:Envelope>';
      const response=await fetcher('https://hnfe.fazenda.mg.gov.br/nfe2/services/NFeStatusServico4',{method:'POST',client,redirect:'error',signal:AbortSignal.timeout(25000),
        headers:{'Content-Type':'application/soap+xml; charset=utf-8; action="'+namespace+'/nfeStatusServicoNF"'},body:payload});
      if(!response.ok)throw new AppError(503,'SEFAZ_HTTP','A SEFAZ de homologação não respondeu à consulta de status.');
      const xml=await response.text();if(xml.length>1024*1024)throw new AppError(503,'SEFAZ_RESPONSE','Resposta da SEFAZ acima do limite.');
      const parsed=parseXML(xml),find=node=>node&&typeof node==='object'?(node.retConsStatServ||Object.values(node).map(find).find(Boolean)):null,ret=find(parsed);
      if(!ret?.cStat)throw new AppError(503,'SEFAZ_RESPONSE','Não foi possível interpretar o status de homologação.');
      if(String(ret.tpAmb)!=='2')throw new AppError(503,'SEFAZ_ENVIRONMENT','Resposta de ambiente fiscal divergente.');
      return {ok:String(ret.cStat)==='107',ambiente:'homologacao',uf:'MG',status:String(ret.cStat),cStat:String(ret.cStat),motivo:String(ret.xMotivo||''),mensagem:String(ret.xMotivo||''),consulta:'status',emissao_real:false};
    }catch(error){if(error instanceof AppError)throw error;throw new AppError(503,'SEFAZ_CONNECTION','Não foi possível estabelecer a conexão com a SEFAZ de homologação usando o A1 web.');}
    finally{client.close();}
  };
}

