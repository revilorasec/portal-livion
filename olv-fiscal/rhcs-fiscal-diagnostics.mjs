import {digits,status,text} from './rhcs-model.mjs';

// Same classification and precedence as Windows 1.0.36's dashboard.
const definitive=new Set(['autorizada','rejeitada','denegada','cancelada']);
const result=(classe,pendente,codigo,motivo)=>({classe,pendente,codigo,motivo});
const protocolValid=value=>digits(value).length>=10;
function fiscalDate(value){
  const source=text(value),iso=source.match(/^(\d{4})-(\d{2})-(\d{2})(?:[T ]|$)/),br=source.match(/^(\d{2})\/(\d{2})\/(\d{4})(?: |$)/);
  if(!iso&&!br)return null;
  const [y,m,d]=iso?iso.slice(1).map(Number):[Number(br[3]),Number(br[2]),Number(br[1])],date=new Date(Date.UTC(y,m-1,d));
  return date.getUTCFullYear()===y&&date.getUTCMonth()===m-1&&date.getUTCDate()===d?date.getTime():null;
}
function identity(record){const match=text(record.numero).match(/^(\d+)(?:\/(\d+))?/);return match?[Number(match[1]),Number(match[2]||record.serie||1)]:[0,0];}
function structural(record,evidence={},includeMissingFiscal=true){
  const [number,series]=identity(record),issued=fiscalDate(record.data),departure=fiscalDate(record.data_saida);
  if(Number(record.quantidade_itens||0)<=0)return result('registro_legado_incompleto',false,'legado_sem_itens','Registro legado sem itens vinculados; não representa uma emissão fiscal completa.');
  if(issued!==null&&departure!==null&&departure<issued)return result('registro_legado_incompleto',false,'data_saida_anterior_emissao','Data de saída anterior à data de emissão; registro estruturalmente inconsistente.');
  if(!record.id||!number||!series||issued===null||!text(record.destinatario))return result('registro_legado_incompleto',false,'estrutura_fiscal_incompleta','Cabeçalho sem a estrutura mínima necessária para uma emissão fiscal completa.');
  if(includeMissingFiscal&&!text(record.situacao)&&!protocolValid(record.protocolo)&&!evidence.xml_encontrado)return result('registro_legado_incompleto',false,'legado_sem_evidencia_fiscal','Chave isolada ou cabeçalho legado sem protocolo, XML ou situação fiscal.');
  return null;
}
function draft(record){
  const local=status(record),[number,series]=identity(record);
  if(record.registro_existe===false)return ['item_orfao','Item sem cabeçalho de nota.'];
  if(definitive.has(local)||/INUTILIZ/i.test(text(record.situacao)))return ['situacao_fiscal_definitiva','A nota já possui situação fiscal definitiva.'];
  if(text(record.chave)||text(record.protocolo))return ['emissao_ja_preparada','A nota já possui chave ou protocolo fiscal.'];
  if(record.ativo===false||['CANCELADO','EXCLUIDO','INATIVO','EMITIDO'].includes(text(record.status_romaneio).toUpperCase()))return ['registro_inativo','O registro foi encerrado, excluído ou desativado.'];
  if(record.registro_teste||['TESTE','TEST','SINTETICO','SINTÉTICO'].includes(text(record.origem).toUpperCase()))return ['registro_teste','Registro identificado como teste.'];
  if(local!=='rascunho')return ['status_nao_editavel','O status não representa um rascunho editável.'];
  if(!number||!series||!record.id)return ['cabecalho_incompleto','Cabeçalho sem identificação suficiente para edição.'];
  if(Number(record.quantidade_itens||0)<=0)return ['sem_itens','Registro sem itens vinculados; tratado como incompleto abandonado.'];
  if(record.editavel===false)return ['legado_nao_editavel','Registro legado sem possibilidade de edição.'];
  return ['rascunho_editavel','Rascunho com cabeçalho e itens disponível para continuar a emissão.'];
}
export function needsFiscalXml(record){return !structural(record,{},false)&&digits(record.chave).length===44&&!definitive.has(status(record))&&!protocolValid(record.protocolo);}
export function classifyFiscalRecord(record,evidence={}){
  const incomplete=structural(record,evidence,false);if(incomplete)return incomplete;
  const local=status(record),situation=text(record.situacao).toUpperCase();
  if(definitive.has(local))return result(local,false,'situacao_'+local,{autorizada:'Nota autorizada registrada localmente.',rejeitada:'Rejeição registrada localmente.',denegada:'Denegação registrada localmente.',cancelada:'Cancelamento registrado localmente.'}[local]);
  if(situation.includes('INUTILIZ'))return result('inutilizada',false,'situacao_inutilizada','Inutilização registrada localmente.');
  if(protocolValid(record.protocolo))return result('autorizada',false,'protocolo_valido','Protocolo fiscal válido encontrado no banco.');
  if(evidence.xml_autorizado)return result('xml_autorizado_banco_incompleto',false,'divergencia_banco_xml','XML autorizado encontrado; o banco local está incompleto.');
  const [draftCode,draftReason]=draft(record);if(draftCode==='rascunho_editavel')return result('rascunho',false,draftCode,draftReason);
  const legacy=structural(record,evidence);if(legacy)return legacy;
  const sending=/ENVIAD|PROCESS|AGUARD|LOTE|CONTING|TRANSMIT/.test(situation),hasEvidence=!!(text(record.protocolo)||evidence.xml_encontrado||sending);
  if(!hasEvidence)return result('historico_incompleto',false,draftCode,'Registro incompleto sem evidência de preparação ou envio fiscal.');
  if(local==='pendente'&&(text(record.chave)||text(record.protocolo)||evidence.xml_encontrado))return result('retorno_local_incompleto',true,'protocolo_ausente','Há evidência local de emissão, mas não foi encontrado retorno fiscal definitivo.');
  if(sending)return result('aguardando_retorno',true,'xml_autorizado_nao_encontrado','A nota foi marcada como preparada ou enviada e ainda não possui desfecho fiscal local.');
  return result('situacao_nao_determinada',true,'retorno_nao_identificado','A evidência local não permite determinar o desfecho fiscal da nota.');
}

export function fiscalXmlEvidence(tree){
  let protocol=false,code='',reason='';const visit=node=>{if(!node||typeof node!=='object')return;for(const [key,value]of Object.entries(node)){const name=key.split(':').at(-1);if(name==='nfeProc'||name==='protNFe')protocol=true;if(name==='cStat')code=text(value);if(name==='xMotivo')reason=text(value);if(value&&typeof value==='object')visit(value);}};visit(tree);
  return {xml_encontrado:true,xml_autorizado:protocol&&['100','150'].includes(code),codigo_status:code,motivo_status:reason};
}
