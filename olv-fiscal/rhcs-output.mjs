import { certificateValue } from './rhcs-certificate.mjs';
import { AppError } from './domain.mjs';
import {createNFeDANFE,draftDANFEModel} from './nfe-danfe.mjs';
export function createDraftPDF(PDFLib){
  const render=createNFeDANFE(PDFLib);
  return (draft,issuer)=>render(draftDANFEModel(draft,issuer));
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

