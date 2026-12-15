import { AppError, APP_KEY, VERSION, allowed, requireAccess } from './domain.mjs';
import { readWindows, documentInfo } from './rhcs-read.mjs';
import { writeWindows } from './rhcs-write.mjs';
import {completeReturnDraft} from './fiscal-draft.mjs';
const ORIGINS=new Set(['https://portal.livionsolutions.com.br','https://revilorasec.github.io']);
const sha=async bytes=>Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',bytes)),b=>b.toString(16).padStart(2,'0')).join('');
export function createWindowsHandler({contextProvider,repositoryFactory,pdfGenerator,extendedRead,extendedWrite,parseXML,now=()=>new Date().toISOString()}){
  return async req=>{
    const origin=req.headers.get('origin'),headers={'Cache-Control':'no-store',Vary:'Origin','Content-Type':'application/json',
      'Access-Control-Allow-Methods':'GET,POST,PUT,DELETE,OPTIONS','Access-Control-Allow-Headers':'authorization,content-type,x-olv-request-id','Access-Control-Expose-Headers':'Content-Disposition'};
    if(ORIGINS.has(origin))headers['Access-Control-Allow-Origin']=origin;
    const reply=(status,data)=>new Response(JSON.stringify(data),{status,headers});
    try{
      if(origin&&!ORIGINS.has(origin))throw new AppError(403,'ORIGIN','Origem não autorizada.');
      if(req.method==='OPTIONS')return new Response(null,{status:204,headers});
      const token=(req.headers.get('authorization')||'').match(/^Bearer (.+)$/)?.[1];
      if(!token||token.length>9000)throw new AppError(401,'AUTH','Abra o OLV Fiscal RHCS pelo Portal Livion.');
      const ctx=await contextProvider(token);requireAccess(ctx,'RHCS','visualizar');
      if(!ctx.user?.email)throw new AppError(403,'IDENTITY','Identidade do usuário indisponível.');
      const url=new URL(req.url),marker='/windows',position=url.pathname.indexOf(marker);
      if(position<0)throw new AppError(404,'NOT_FOUND','Operação não encontrada.');
      const path=url.pathname.slice(position+marker.length),params=url.searchParams;
      if(params.has('empresa')&&params.get('empresa').toLowerCase()!=='rhcs'||params.has('company')&&params.get('company')!=='RHCS')throw new AppError(403,'COMPANY','Este aplicativo atende exclusivamente à RH Comércio.');
      if(['/api/login','/api/logout','/api/trocar-senha','/api/admin/encerrar-sic'].includes(path))throw new AppError(423,'PORTAL_ACCOUNT','A conta e a sessão são gerenciadas pelo Portal Livion.');
      if(/\/transmitir$|\/cancelar$|\/cce$/.test(path)&&!path.startsWith('/api/romaneio/'))throw new AppError(423,'FISCAL_NOT_CONFIGURED','Use o menu Emissão fiscal para transmitir notas e registrar eventos. Para notas antigas emitidas pelo Windows, registre os eventos no Windows.');
      const repo=repositoryFactory();
      if(req.method==='GET'){
        const download=path.match(/^\/api\/(?:arquivo|arquivo-autorizado)\/(xml|pdf)\/(\d{44})$/);
        if(download){const info=await documentInfo(repo,download[1],download[2]);if(!info){const doc=await repo.fiscalByKey?.(download[2]);if(doc&&extendedRead){const file=await extendedRead(repo,'/api/fiscal/documentos/'+doc.id+'/'+download[1],params,ctx);if(file instanceof Response)return new Response(file.body,{status:file.status,headers:{...headers,...Object.fromEntries(file.headers)}});}throw new AppError(404,'DOCUMENT','Arquivo não encontrado no histórico copiado.');}
          const file=await repo.file(info.objectKey);return new Response(file.body,{headers:{...headers,'Content-Type':download[1]==='pdf'?'application/pdf':'application/xml',
            'Content-Disposition':`attachment; filename="NFE_${download[2]}.${download[1]}"`,'X-Content-Type-Options':'nosniff'}});
        }
        const preview=path.match(/^\/api\/devolucao\/(rascunho-pdf|xml)\/([0-9a-f-]{36})$/);
        if(preview){const draft=(await repo.data('webDrafts')).find(d=>d.token===preview[2]&&d.status!=='EXCLUIDO');if(!draft)throw new AppError(404,'DRAFT','Rascunho não encontrado.');
          if(preview[1]==='xml')return new Response(draftXML(draft),{headers:{...headers,'Content-Type':'application/xml','Content-Disposition':'attachment; filename="RASCUNHO_SEM_VALOR_FISCAL.xml"'}});
          if(!pdfGenerator)throw new AppError(503,'PDF','Gerador de PDF indisponível.');
          const [issuer,origins]=await Promise.all([repo.data('DADOSEMPRESA'),draft.type==='VENDA'?[]:repo.data('GNFEENTRADA')]);
          return new Response(await pdfGenerator(completeReturnDraft(draft,origins),issuer[0]),{headers:{...headers,'Content-Type':'application/pdf','Content-Disposition':'attachment; filename="RASCUNHO_NFE_'+draft.nnf+'_'+String(draft.serie||'001').padStart(3,'0')+'.pdf"'}});
        }
        const extra=extendedRead?await extendedRead(repo,path,params,ctx):undefined;
        if(extra instanceof Response)return new Response(extra.body,{status:extra.status,headers:{...headers,...Object.fromEntries(extra.headers),'X-Content-Type-Options':'nosniff'}});
        if(extra!==undefined)return reply(200,extra);
        const data=await readWindows(repo,path,params,ctx,{parseXML});if(data!==undefined)return reply(200,data);
      }else{
        if(path==='/api/sessao/heartbeat')return reply(200,{pode_editar:true,coordenador_disponivel:true,tipo_cliente:'web'});
        const action=path.startsWith('/api/fiscal/')?'visualizar':/\/cadastros|\/clientes|\/transportadoras|\/fornecedores|\/naturezas|preferencias-transportadoras/.test(path)?'cadastros':'editar_rascunhos';
        requireAccess(ctx,'RHCS',action);
        if(path==='/api/empresa-config'&&!ctx.administrator)throw new AppError(403,'FORBIDDEN','Somente o administrador pode configurar a empresa.');
        const requestId=req.headers.get('x-olv-request-id');
        if(!/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(requestId||''))throw new AppError(400,'REQUEST_ID','Identificador de gravação ausente. Atualize o aplicativo.');
        if(Number(req.headers.get('content-length'))>12*1024*1024)throw new AppError(413,'TOO_LARGE','Arquivo acima do limite de testes.');
        const bytes=new Uint8Array(await req.arrayBuffer());if(bytes.byteLength>12*1024*1024)throw new AppError(413,'TOO_LARGE','Arquivo acima do limite de testes.');
        const context={actor:ctx.user.email,requestId,fingerprint:await sha(new TextEncoder().encode(req.method+' '+path+' '+await sha(bytes))),action:path,now:now(),ctx};
        const replay=await repo.replay?.(context);if(replay!==undefined)return reply(200,replay);
        const extra=extendedWrite?await extendedWrite(repo,path,req,bytes,context):undefined;
        if(extra!==undefined)return reply(200,extra);
        let body;try{body=JSON.parse(new TextDecoder().decode(bytes));}catch{throw new AppError(400,'JSON','Dados de gravação inválidos.');}
        const data=await writeWindows(repo,path,req.method,body,context);if(data!==undefined)return reply(200,data);
      }
      throw new AppError(404,'NOT_FOUND','Esta operação ainda não está disponível no OLV Fiscal RHCS Web.');
    }catch(error){
      if(error instanceof AppError)return reply(error.status,{erro:error.message,error:error.message,code:error.code,...(error.details||{})});
      console.error('olv-rhcs-api',error?.name||'Error');return reply(503,{erro:'Não foi possível concluir. Os dados do Windows permanecem preservados.'});
    }
  };
}
function draftXML(draft){const esc=value=>String(value??'').replace(/[<>&"']/g,c=>({'<':'&lt;','>':'&gt;','&':'&amp;','"':'&quot;',"'":'&apos;'}[c]));
  return '<?xml version="1.0" encoding="UTF-8"?><RascunhoOLV ambiente="homologacao" semValorFiscal="true"><identificacao>'+esc(draft.label)+'</identificacao><destinatario>'+esc(draft.dest.nome)+'</destinatario><itens>'+draft.itens.map(i=>'<item><codigo>'+esc(i.codigo)+'</codigo><descricao>'+esc(i.descricao)+'</descricao><quantidade>'+esc(i.quantidade)+'</quantidade><valorUnitario>'+esc(i.vlr_unit)+'</valorUnitario></item>').join('')+'</itens></RascunhoOLV>';}

