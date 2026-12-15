import { AppError,allowed } from './domain.mjs';
import { catalogView, digits, text } from './rhcs-model.mjs';
import { certificateMetadata, parseA1 } from './rhcs-certificate.mjs';
import { transaction } from './rhcs-write.mjs';
import { createRomaneioExtension } from './rhcs-romaneio.mjs';
const entryCFOP=value=>text(value).replace(/^5/,'1').replace(/^6/,'2').replace(/^7/,'3');
export function createExtensions({parseXML,forge,readWorkbook,testSefaz,fiscal,backup}){
  const romaneio=createRomaneioExtension({readWorkbook});
  const extendedRead=async(repo,path,params,ctx)=>{
    if(backup&&path.startsWith('/api/backups'))return backup.read(repo,path,params,ctx);
    if(fiscal&&path.startsWith('/api/fiscal/'))return fiscal.read(repo,path,params,ctx);
    if(path==='/api/certificados'){
      if(!ctx.administrator)throw new AppError(403,'FORBIDDEN','Somente o administrador pode consultar o certificado web.');
      const cert=await certificateMetadata(repo);return cert?[{...cert,ativo:true,associado_empresa:true,dias_restantes:Math.floor((Date.parse(cert.expiresAt)-Date.now())/86400000)}]:[];
    }
    if(path==='/api/sefaz-status'){
      if(!ctx.administrator)throw new AppError(403,'FORBIDDEN','Somente o administrador pode testar a conexão fiscal.');
      return testSefaz(repo);
    }
    if(path==='/api/usuarios')return [{usuario:ctx.user.email,nome:ctx.user.name,admin:ctx.administrator,empresas:['rhcs'],permissoes:{emitir:ctx.administrator,cadastros:ctx.administrator}}];
    if(path==='/api/preferencias-transportadoras'){
      const rows=await repo.data('SICNOVO_CLIENTETRANSP');return {globais:rows.filter(r=>r.todos).map(r=>r.id_transp),cliente:rows.filter(r=>Number(r.id_cliente)===Number(params.get('cliente_id'))).map(r=>r.id_transp),transportadoras:rows.filter(r=>Number(r.id_cliente)===Number(params.get('cliente_id'))||r.todos).map(r=>r.id_transp)};
    }
    if(path==='/api/web/settings'){
      const metadata=await repo.data('metadata');return {company:'RH Comércio',environment:'homologacao',sourceDate:metadata.exportedAt,
        notesIn:(await repo.data('GNFEENTRADA')).length,notesOut:(await repo.data('GNFE')).length,documents:(await repo.data('documentIndex')).length,
        storage:'Armazenamento privado do Portal Livion',user:ctx.user,administrator:ctx.administrator};
    }
    if(path==='/api/web/backup'){
      if(!allowed(ctx,'RHCS','exportar'))throw new AppError(403,'FORBIDDEN','Seu usuário não pode exportar os dados.');
      const keys=['DADOSEMPRESA','CLIENTES','TRANSPORTADORA','NATUREZAOP','GNFEENTRADA','PRODUTOSNFEENTRADA','GNFE','PRODUTOSNFE','classification','controls','webDrafts','serviceDrafts','documentIndex','metadata','columnTypes'];
      return {company:'RHCS',environment:'homologacao',exportedAt:new Date().toISOString(),collections:Object.fromEntries(await Promise.all(keys.map(async key=>[key,await repo.data(key)])))};
    }
    if(path==='/api/servicos/rascunhos')return {rascunhos:await repo.data('serviceDrafts')};
    return undefined;
  };
  const extendedWrite=async(repo,path,req,bytes,context)=>{
    if(backup&&path.startsWith('/api/backups/'))return backup.write(repo,path,req,bytes,context);
    if(fiscal&&path.startsWith('/api/fiscal/'))return fiscal.write(repo,path,req,bytes,context);
    if(path.startsWith('/api/romaneio/'))return romaneio(repo,path,req,bytes,context);
    if(path==='/api/certificados/importar'){
      if(!context.ctx.administrator)throw new AppError(403,'FORBIDDEN','Somente o administrador pode cadastrar o A1 web.');
      const form=await new Response(bytes,{headers:{'Content-Type':req.headers.get('content-type')}}).formData();
      const file=form.get('arquivo'),password=String(form.get('senha')||'');if(!(file instanceof Blob))throw new AppError(400,'A1','Selecione um arquivo A1.');
      const company=(await repo.data('DADOSEMPRESA'))[0],value=parseA1(forge,new Uint8Array(await file.arrayBuffer()),password,company.cnpj);
      value.metadata.importedBy=context.actor;
      await repo.request('/rest/v1/rpc/olv_rhcs_hml_cert_set',{method:'POST',body:JSON.stringify({p_value:value})});
      return {ok:true,mensagem:'A1 da RH Comércio cadastrado com proteção criptográfica no Portal. A instalação Windows permanece preservada.'};
    }
    if(path==='/api/certificados/ativar'){
      if(!context.ctx.administrator)throw new AppError(403,'FORBIDDEN','Somente o administrador pode configurar o A1.');
      if(!await certificateMetadata(repo))throw new AppError(423,'A1_REQUIRED','Cadastre primeiro o A1 web.');return {ok:true};
    }
    if(path==='/api/servicos/rascunhos'){
      const body=JSON.parse(new TextDecoder().decode(bytes));
      if(!text(body.destinatario)||!text(body.descricao)||!Number.isFinite(Number(body.valor))||Number(body.valor)<=0)throw new AppError(400,'SERVICE','Preencha destinatário, descrição e valor do serviço.');
      return transaction(repo,['serviceDrafts','DADOSEMPRESA'],data=>{
        const previous=body.id?data.serviceDrafts.find(d=>d.id===body.id):null;if(body.id&&!previous)throw new AppError(404,'NOT_FOUND','Rascunho não encontrado.');
        const record={...(previous?.onlyHomologation?{onlyHomologation:true}:{}),id:previous?.id||crypto.randomUUID(),destinatario:text(body.destinatario).slice(0,200),documento:digits(body.documento),descricao:text(body.descricao).slice(0,4000),
          valor:Number(body.valor),codigoServico:text(body.codigoServico).slice(0,20),municipio:text(data.DADOSEMPRESA[0].codmun),environment:'homologacao',status:'RASCUNHO',updatedAt:context.now,actor:context.actor};
        for(const key of ['nbs','competencia','regimeApuracao','retencaoISS','aliquotaISS','percentualSimples','codmun','cep','endereco','numero','bairro','municipioPrestacao'])record[key]=text(body[key]??previous?.[key]).slice(0,255);
        if(previous)data.serviceDrafts[data.serviceDrafts.indexOf(previous)]=record;else data.serviceDrafts.push(record);return {ok:true,id:record.id};
      },context);
    }
    if(path==='/api/importar-xml'){
      const form=await new Response(bytes,{headers:{'Content-Type':req.headers.get('content-type')}}).formData(),file=form.get('arquivo');
      if(!(file instanceof Blob))throw new AppError(400,'XML','Selecione o XML da NF-e.');
      const xml=await file.text();if(/<!DOCTYPE|<!ENTITY/i.test(xml))throw new AppError(400,'XML','Declarações externas não são aceitas.');
      let parsed;try{parsed=parseXML(xml);}catch{throw new AppError(400,'XML','XML inválido.');}
      const process=parsed.nfeProc||parsed.procNFe||parsed,nfe=process.NFe,info=nfe?.infNFe;
      if(!info||!/^NFe\d{44}$/.test(info['@_Id']||''))throw new AppError(400,'XML','O arquivo não contém uma NF-e válida.');
      const key=info['@_Id'].slice(3),company=(await repo.data('DADOSEMPRESA'))[0],isRecipient=digits(info.dest?.CNPJ||info.dest?.CPF)===digits(company.cnpj);
      if(!isRecipient)throw new AppError(400,'XML_RECIPIENT','O destinatário do XML não é a RH Comércio.');
      if(digits(info.emit?.CNPJ)!==key.slice(6,20))throw new AppError(400,'XML_ISSUER','A chave não corresponde ao emitente informado no XML.');
      const items=(Array.isArray(info.det)?info.det:[info.det]).filter(Boolean).map(det=>({codigo:text(det.prod?.cProd),descricao:text(det.prod?.xProd),ncm:text(det.prod?.NCM),cfop:text(det.prod?.CFOP),
        unidade:text(det.prod?.uCom),quantidade:Number(det.prod?.qCom),vlr_unit:Number(det.prod?.vUnCom),vlr_total:Number(det.prod?.vProd)}));
      if(!items.length||items.some(i=>!Number.isFinite(i.quantidade)||i.quantidade<=0||!Number.isFinite(i.vlr_unit)||i.vlr_unit<0))throw new AppError(400,'XML','Itens do XML inválidos.');
      const token=crypto.randomUUID(),objectKey='test/'+token+'.xml';
      await repo.putFile(objectKey,new TextEncoder().encode(xml),'application/xml');
      const incoming=await repo.data('GNFEENTRADA'),duplicate=incoming.some(r=>text(r.chave)===key);
      const issuer=info.emit||{},address=issuer.enderEmit||{};
      const result={token,chave:key,numero:text(info.ide?.nNF),serie:text(info.ide?.serie),emitente:issuer.xNome,cnpj:issuer.CNPJ,data:text(info.ide?.dhEmi||info.ide?.dEmi),
        valor:Number(info.total?.ICMSTot?.vNF||0),dest_ok:isRecipient,duplicada:duplicate,itens:items,natureza:info.ide?.natOp,cfop:items[0].cfop,
        destinatario:text(info.dest?.xNome),cnpj_dest:text(info.dest?.CNPJ),arquivo:file.name,
        cnpj_emitente:text(issuer.CNPJ),qtd_itens:items.length,avisos:[],transportadora:text(info.transp?.transporta?.xNome),
        cfop_entrada:entryCFOP(items[0].cfop)};
      return transaction(repo,['settings'],data=>{data.settings.xmlImports??={};
        for(const [id,pending]of Object.entries(data.settings.xmlImports))if(Date.parse(context.now)-Date.parse(pending.createdAt)>86400000)delete data.settings.xmlImports[id];
        if(Object.keys(data.settings.xmlImports).length>=100)throw new AppError(409,'XML_LIMIT','Confirme as análises pendentes antes de importar novos arquivos.');
        data.settings.xmlImports[token]={key,info,items,objectKey,actor:context.actor,createdAt:context.now};return result;
      },context);
    }
    if(path==='/api/importar-xml/confirmar'){
      const body=JSON.parse(new TextDecoder().decode(bytes));
      return transaction(repo,['settings','GNFEENTRADA','PRODUTOSNFEENTRADA','columnTypes','documentIndex','DADOSEMPRESA'],data=>{
        const pending=data.settings.xmlImports?.[body.token];if(!pending||pending.actor!==context.actor)throw new AppError(404,'XML','Análise de XML não encontrada para seu usuário.');
        const {info,key,items,objectKey}=pending;
        if(Date.parse(context.now)-Date.parse(pending.createdAt)>86400000)throw new AppError(409,'XML_EXPIRED','Esta análise expirou. Selecione o XML novamente.');
        if(digits(info.dest?.CNPJ||info.dest?.CPF)!==digits(data.DADOSEMPRESA[0].cnpj))throw new AppError(400,'XML_RECIPIENT','O destinatário do XML não é a RH Comércio.');
        if(data.GNFEENTRADA.some(r=>text(r.chave)===key))throw new AppError(409,'DUPLICATE','Esta NF-e já foi importada.');
        const issuer=info.emit||{},address=issuer.enderEmit||{},number=text(info.ide.nNF)+'/'+text(info.ide.serie).padStart(3,'0');
        const id=Math.max(0,...data.GNFEENTRADA.map(r=>Number(r.id_nfe)||0))+1;
        data.GNFEENTRADA.push({id_nfe:id,numnfe:number,serie:text(info.ide.serie),nomecli:text(issuer.xNome),cnpj:digits(issuer.CNPJ),chave:key,protocolo:'',situacao:'Importada - XML',
          dtaemi:text(info.ide.dhEmi||info.ide.dEmi),valortot:Number(info.total?.ICMSTot?.vNF||0),naturezaop:info.ide.natOp,cfop:entryCFOP(items[0].cfop),
          c0:text(issuer.xNome),c1:text(address.xLgr),c2:text(address.nro),c3:text(address.xBairro),c4:text(address.xMun),c5:text(address.UF),c6:text(address.CEP),c7:digits(issuer.CNPJ),c8:text(issuer.IE)});
        let itemId=Math.max(0,...data.PRODUTOSNFEENTRADA.map(r=>Number(r.id_prodnfe)||0));
        for(const i of items)data.PRODUTOSNFEENTRADA.push({id_prodnfe:++itemId,numnfe:number,serie:text(info.ide.serie),p0:i.codigo,p1:i.descricao,p4:i.unidade,
          p5:i.quantidade,p6:i.vlr_unit,p7:i.vlr_total,ncm:i.ncm,cfop:entryCFOP(i.cfop)});
        data.documentIndex.push({path:fileName(key),objectKey,sha256:'',copied:true,bytes:0});delete data.settings.xmlImports[body.token];
        return {ok:true,id,numero:number};
      },context,{appendKeys:['GNFEENTRADA','PRODUTOSNFEENTRADA','documentIndex']});
    }
    return undefined;
  };
  return {extendedRead,extendedWrite};
}
const fileName=key=>'xml-entrada/'+key+'-nfe.xml';

