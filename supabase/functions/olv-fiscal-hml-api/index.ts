import {createBackupService} from '../../../olv-fiscal/backup-service.mjs';
import {createFiscalHistory} from '../../../olv-fiscal/fiscal-history.mjs';
import { createHandler } from '../../../olv-fiscal/handler.mjs';
import { createWindowsHandler } from '../../../olv-fiscal/windows-handler.mjs';
import { RhcsRepository } from '../../../olv-fiscal/rhcs-repository.mjs';
import { createExtensions } from '../../../olv-fiscal/rhcs-extensions.mjs';
import { createDraftPDF,createSefazStatus } from '../../../olv-fiscal/rhcs-output.mjs';
import { AppError,VERSION } from '../../../olv-fiscal/domain.mjs';
import { XMLParser,XMLBuilder } from 'npm:fast-xml-parser@5.12.1';
import {SignedXml} from 'npm:xml-crypto@6.4.0';
import bwip from 'npm:bwip-js@4.11.4';
import JSZip from 'npm:jszip@3.10.1';
import {createDocumentMigration} from '../../../olv-fiscal/fiscal-migration.mjs';
import {createFiscalWire} from '../../../olv-fiscal/fiscal-wire.mjs';
import {createFiscalService} from '../../../olv-fiscal/fiscal-service.mjs';
import {createFiscalPDF} from '../../../olv-fiscal/fiscal-pdf.mjs';
import {createNFSeTransport} from '../../../olv-fiscal/fiscal-nfse-transport.mjs';
import {createFiscalActions} from '../../../olv-fiscal/fiscal-actions.mjs';
import {createFiscalActionPDF} from '../../../olv-fiscal/fiscal-actions-pdf.mjs';
import forge from 'npm:node-forge@1.4.4';
import * as PDFLib from 'npm:pdf-lib@1.17.1';
import ExcelJS from 'npm:exceljs@4.4.0';
const parser=new XMLParser({ignoreAttributes:false,removeNSPrefix:true,parseTagValue:false,parseAttributeValue:false,processEntities:false});
const parseXML=(xml:string)=>parser.parse(xml);
const url=Deno.env.get('SUPABASE_URL')!,key=Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!;
const contextProvider=async(token:string)=>{
  const response=await fetch(url+'/functions/v1/portal-api/context',{headers:{Authorization:'Bearer '+token},signal:AbortSignal.timeout(15000)});
  if(!response.ok)throw new AppError(response.status===401?401:403,'PORTAL_ACCESS','Entre novamente no Portal Livion ou verifique sua permissão no OLV Fiscal.');
  return response.json();
};
const readWorkbook=async(bytes:Uint8Array)=>{
  const workbook=new ExcelJS.Workbook();await workbook.xlsx.load(bytes);
  const worksheets=[];
  for(const sheet of workbook.worksheets){
    if(sheet.rowCount>25000||sheet.columnCount>150)throw new AppError(400,'WORKBOOK_LIMIT','Planilha acima do limite de 25.000 linhas e 150 colunas.');
    const rows:unknown[][]=[];sheet.eachRow({includeEmpty:true},row=>rows.push(Array.from({length:sheet.columnCount},(_,i)=>{const cell=row.getCell(i+1),value=cell.value;if(typeof value==='number')return value;if(value&&typeof value==='object'&&'result' in value)return value.result;return cell.text;})));
    worksheets.push({name:sheet.name,rows});
  }return {worksheets};
};
const createClient=(options:unknown)=>Deno.createHttpClient(options as Deno.CreateHttpClientOptions);
const buildXML=(value:unknown)=>new XMLBuilder({ignoreAttributes:false,format:false,suppressEmptyNode:false}).build(value);
const getNFSeConfig=async(metadataOnly:boolean)=>{const repo=new RhcsRepository(url,key);return (await repo.request('/rest/v1/rpc/olv_rhcs_nfse_transport_get',{method:'POST',body:JSON.stringify({p_metadata_only:metadataOnly})})).json();};
const wire=createFiscalWire({createClient,parseXML,buildXML,nfseTransport:createNFSeTransport({getConfig:()=>getNFSeConfig(false)})});
const fiscal=createFiscalService({SignedXml,wire,fiscalHistory:createFiscalHistory({wire,parseXML}),fiscalActions:createFiscalActions({SignedXml,wire,parseXML,buildXML,pdfGenerator:createFiscalActionPDF(PDFLib)}),nfseTransportReady:async()=>!!(await getNFSeConfig(true))?.configured,pdfGenerator:createFiscalPDF(PDFLib,bwip,parseXML),migrateDocuments:createDocumentMigration({readZip:(bytes:Uint8Array)=>JSZip.loadAsync(bytes)})});
const extensions=createExtensions({parseXML,forge,readWorkbook,fiscal,backup:createBackupService(),testSefaz:createSefazStatus({parseXML,createClient})});
const windows=createWindowsHandler({contextProvider,repositoryFactory:()=>new RhcsRepository(url,key),pdfGenerator:createDraftPDF(PDFLib),parseXML,...extensions});
const legacy=createHandler({contextProvider});
Deno.serve(req=>{
  const path=new URL(req.url).pathname;
  if(path.includes('/windows/'))return windows(req);
  if(path.endsWith('/health')&&req.method==='GET')return Response.json({ok:true,name:'OLV Fiscal RHCS',version:VERSION,environments:['homologacao','producao'],storage:'private-supabase',historyImported:true,emissionEnabled:true,productionRequiresConfigurationAndHomologation:true},{headers:{'Cache-Control':'no-store'}});
  return legacy(req);
});

