(function(){
 'use strict';const e=value=>String(value??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
 const $f=id=>document.getElementById(id),today=()=>new Date().toLocaleDateString('sv-SE');let cfgCache=null,showHomologation=false;
 const config=async(force=false)=>{if(!cfgCache||force)cfgCache=await api('/api/fiscal/config');return cfgCache;};
 const options=(values,current)=>values.map(([v,label])=>`<option value="${v}" ${String(current)===v?'selected':''}>${e(label)}</option>`).join('');
 const input=(label,id,value='',attributes='')=>`<label class="campo"><span>${label}</span><input id="${id}" value="${e(value)}" ${attributes}></label>`;
 const select=(label,id,values,current)=>`<label class="campo"><span>${label}</span><select id="${id}">${options(values,current)}</select></label>`;
 const mode=(cfg,kind,onlyTest=false)=>select('Ambiente de emissão','fiscalEnvironment',[['2','Homologação - SEM VALOR FISCAL'],...(cfg.config.productionEnabled&&cfg.homologation[kind]&&!onlyTest?[['1','PRODUÇÃO - nota fiscal real']]:[])],!onlyTest&&cfg.config.defaultEnvironment==='1'&&cfg.homologation[kind]?'1':'2');
 const links=doc=>`<a class="btn btn-claro" href="/api/fiscal/documentos/${doc.id}/xml" download>XML</a> <a class="btn btn-claro" href="/api/fiscal/documentos/${doc.id}/pdf" download>${doc.kind==='NFE'?'DANFE':'DANFSe'}</a>${doc.kind==='NFE'&&['AUTORIZADO','CANCELADO'].includes(doc.status)?` <button type="button" class="btn btn-claro" data-fiscal-events="${doc.id}">Eventos da NF-e</button>`:''}`;
 function result(doc){const authorized=doc.status==='AUTORIZADO',label=authorized?(Number(doc.environment)===2?'AUTORIZADA EM HOMOLOGAÇÃO - SEM VALOR FISCAL':'NOTA FISCAL AUTORIZADA'):doc.status;
  return `<div class="portal-note"><b>${e(label)}</b><p>${e(doc.kind)} nº ${e(doc.number)} · série ${e(doc.series)}${doc.protocol?' · protocolo / número autorizado '+e(doc.protocol):''}</p>${doc.last_error?`<p role="alert">${e(doc.last_error.code)} — ${e(doc.last_error.message)}</p>`:''}${links(doc)} ${!['AUTORIZADO','CANCELADO'].includes(doc.status)?`<button type="button" class="btn btn-claro" data-fiscal-consult="${doc.id}">Consultar processamento</button>`:''}</div>`;
 }
 async function consult(id,target){const data=await apiPost('/api/fiscal/documentos/'+id+'/consultar',{});target.innerHTML=result(data);return data;}
 document.addEventListener('click',async event=>{const button=event.target.closest('[data-fiscal-consult]');if(!button)return;button.disabled=true;try{await consult(button.dataset.fiscalConsult,button.closest('.portal-note'));}catch(error){alert(error.message);}finally{button.disabled=false;}});
 const finalized=doc=>['AUTORIZADO','CANCELADO'].includes(doc?.status);
 const inProgress=doc=>['ENVIANDO','PROCESSANDO','INCERTO'].includes(doc?.status);
 function isSameNFe(doc,id,environment){
  return doc?.kind==='NFE'&&String(doc.source_id)===String(id)&&Number(doc.environment)===environment&&
    /^[0-9a-f-]{36}$/i.test(doc.id)&&!!doc.number&&doc.series!=null;
 }
 async function findNFe(id,environment){
  const {documento}=await api('/api/fiscal/nfe/rascunho/'+encodeURIComponent(id)+'?ambiente='+environment);
  if(documento!==null&&!isSameNFe(documento,id,environment))throw Error('Não foi possível identificar a NF-e desta operação.');
  return documento;
 }
 function showNFeOutcome(id,environment,doc){
  const prod=environment===1,done=finalized(doc),authorized=doc?.status==='AUTORIZADO';
  const title=authorized?(prod?'NF-e autorizada':'NF-e autorizada em homologação'):
    doc?.status==='CANCELADO'?'NF-e cancelada':'Confirmação pendente';
  const number=doc?e(doc.number)+'/'+e(String(doc.series).padStart(3,'0')):'';
  const notice=!prod?'Homologação · sem valor fiscal':authorized?'Produção · autorização confirmada pela SEFAZ':
    doc?.status==='CANCELADO'?'Produção · documento cancelado':'Produção · aguarde a confirmação';
  const files=done?`<div class="nfe-downloads">
   <a class="btn" href="/api/fiscal/documentos/${doc.id}/pdf" download>Baixar DANFE (PDF)</a>
   <a class="btn btn-claro" href="/api/fiscal/documentos/${doc.id}/xml" download>Baixar XML${authorized?' autorizado':''}</a>
  </div>`:`<p role="alert">Não transmita novamente. Consulte a situação desta operação em Emissão web.</p>
   <button type="button" class="btn" data-check-nfe>Verificar situação no portal</button><p role="status"></p>`;
  const html=`<div id="nfeResultado" class="painel" tabindex="-1">
   <div class="modal-corpo"><p class="nfe-ambiente">${notice}</p>
   <h1>${title} ${number}</h1>
   ${doc?.protocol?'<p>Protocolo de autorização <strong>'+e(doc.protocol)+'</strong></p>':''}
   ${doc?.access_key?'<p>Chave de acesso <span class="mono">'+e(doc.access_key)+'</span></p>':''}
   ${files}
   ${done&&prod?'<p class="nfe-ajuda">Os arquivos também ficam disponíveis em Notas emitidas.</p>':''}</div>
   <div class="acoes"><button type="button" class="btn btn-claro" data-open-history>${prod&&done?'Ver notas emitidas':'Abrir Emissão web'}</button></div>
  </div>`;
  cfgCache=null;
  fecharModal(true);
  $f('modalAcoes').replaceChildren();$f('modalCorpo').replaceChildren();
  $f('pagina').innerHTML=html;
  const panel=$f('nfeResultado');
  if(prod&&authorized)window.olvDrive?.outcome(panel,doc);
  const destination=prod&&done?'emitidas':'fiscal-emissao';
  document.querySelectorAll('.menu a[data-pagina]').forEach(link=>link.classList.toggle('ativo',link.dataset.pagina===destination));
  panel.querySelector('[data-open-history]').onclick=()=>irPara(destination);
  const check=panel.querySelector('[data-check-nfe]');
  if(check)check.onclick=async()=>{
   check.disabled=true;
   try{
    const current=await findNFe(id,environment);
    if(!panel.isConnected)return;
    if(finalized(current)){showNFeOutcome(id,environment,current);return;}
    panel.querySelector('[role=status]').textContent=current?'Situação atual no portal — '+current.status:'A autorização ainda não foi localizada.';
   }catch{panel.querySelector('[role=status]').textContent='Consulta indisponível. Verifique em Emissão web antes de continuar.';}
   finally{check.disabled=false;}
  };
  panel.focus();panel.scrollIntoView?.({block:'start'});
 }
 window.olvMostrarNFeEmitida=async id=>{
  let doc;
  try{doc=await findNFe(id,1);}catch{ /* Preserve the non-editable state if the lookup is unavailable. */ }
  showNFeOutcome(id,1,doc);
 };
 async function openNFe(id){
  const [draft,cfg]=await Promise.all([api('/api/rascunho/'+id),config(true)]);if(!cfg.canEmit)throw Error('Seu usuário não tem permissão de emissão fiscal.');
  if(finalized(draft))return window.olvMostrarNFeEmitida(id);
  const tax=draft.fiscal||{csosn:draft.type==='VENDA'?'102':'400',pisCst:draft.type==='VENDA'?'99':draft.cfop.startsWith('5')?'01':'99',cofinsCst:draft.type==='VENDA'?'99':draft.cfop.startsWith('5')?'01':'99',pisRate:0,cofinsRate:0,ipiCst:draft.type==='VENDA'?'':'53',ipiEnq:'999'};
  $f('modalTitulo').textContent='Emitir NF-e · RH Comércio';$f('modalCorpo').innerHTML=`<p class="portal-note">${e(draft.dest.nome)} · CFOP ${e(draft.cfop)} · ${draft.itens.length} item(ns). A homologação usa a série 889 e não gera documento com validade fiscal.</p><form id="fiscalNfeForm"><div class="portal-form">${mode(cfg,'NFE',draft.onlyHomologation)}${select('Finalidade','fiscalPurpose',[['1','NF-e normal / retorno de conserto'],['4','Devolução de mercadorias']],tax.finalidade||'1')}${select('CSOSN','fiscalCsosn',[['102','102 - Sem permissão de crédito'],['103','103 - Isenção por faixa de receita'],['300','300 - Imune'],['400','400 - Não tributada pelo Simples'],['500','500 - ICMS cobrado anteriormente por ST']],tax.csosn)}${select('Pagamento','fiscalPayment',[['01','Dinheiro'],['15','Boleto bancário'],['17','PIX'],['18','Transferência bancária'],['90','Sem pagamento']],draft.type==='VENDA'?tax.paymentCode||'01':'90')}${select('CST PIS','fiscalPis',[['01','01 - Alíquota básica'],['04','04 - Tributação monofásica'],['06','06 - Alíquota zero'],['07','07 - Isenta'],['08','08 - Sem incidência'],['09','09 - Suspensão'],['49','49 - Outras saídas'],['99','99 - Outras operações']],tax.pisCst)}${input('Alíquota PIS (%)','fiscalPisRate',tax.pisRate||0,'type="number" min="0" max="100" step="0.0001"')}${select('CST COFINS','fiscalCofins',[['01','01 - Alíquota básica'],['04','04 - Tributação monofásica'],['06','06 - Alíquota zero'],['07','07 - Isenta'],['08','08 - Sem incidência'],['09','09 - Suspensão'],['49','49 - Outras saídas'],['99','99 - Outras operações']],tax.cofinsCst)}${input('Alíquota COFINS (%)','fiscalCofinsRate',tax.cofinsRate||0,'type="number" min="0" max="100" step="0.0001"')}${select('IPI','fiscalIpi',[['','Não informar IPI'],['53','53 - Saída não tributada']],tax.ipiCst)}${input('Código de enquadramento do IPI','fiscalIpiEnq',tax.ipiEnq||'999','maxlength="3"')}</div>${window.olvRTCForm(draft,tax)}<label style="display:flex;gap:8px;margin-top:16px"><input id="fiscalReviewed" type="checkbox" required><span>Conferi destinatário, CFOP, NCM, tributação e valores desta operação.</span></label><p id="fiscalNfeStatus" role="status"></p></form>`;
  $f('modalAcoes').innerHTML='<button class="btn btn-claro" onclick="fecharModal()">Voltar</button><button type="submit" form="fiscalNfeForm" class="btn">Assinar e transmitir NF-e</button>';$f('modalFundo').classList.add('aberto');
  window.olvRTCBind(draft);$f('modalFundo').scrollTop=0;
  const readProfile=()=>({csosn:$f('fiscalCsosn').value,pisCst:$f('fiscalPis').value,cofinsCst:$f('fiscalCofins').value,pisRate:$f('fiscalPisRate').value,cofinsRate:$f('fiscalCofinsRate').value,ipiCst:$f('fiscalIpi').value,ipiEnq:$f('fiscalIpiEnq').value,paymentCode:$f('fiscalPayment').value,finalidade:$f('fiscalPurpose').value,rtc:window.olvRTCRead()});
  const preview=document.createElement('button');preview.type='button';preview.className='btn btn-claro';preview.textContent='Salvar conferência e baixar rascunho';$f('modalAcoes').insertBefore(preview,$f('modalAcoes').lastElementChild);
  const cloud=document.createElement('button');cloud.type='button';cloud.className='btn btn-claro';cloud.textContent='Enviar rascunho para o OneDrive';
  if(window.olvDrive)preview.after(cloud);
  preview.onclick=()=>savePreview(false);
  cloud.onclick=()=>savePreview(true);
  async function savePreview(toDrive){if(preview.disabled||!$f('fiscalNfeForm').reportValidity())return;cloud.disabled=preview.disabled=true;try{const profile=readProfile();await apiPost('/api/fiscal/validar',{kind:'NFE',source_id:id,fiscal:profile});await apiPost('/api/rascunho/'+id,{fiscal:profile});if(toDrive){window.olvDrive.send({rascunho:id});return;}const a=document.createElement('a');a.href='/api/devolucao/rascunho-pdf/'+draft.token;a.download='';document.body.appendChild(a);a.click();a.remove();$f('fiscalNfeStatus').textContent='Conferência salva e rascunho preparado. Nenhuma nota foi transmitida.';}catch(error){$f('fiscalNfeStatus').textContent=error.message;}finally{cloud.disabled=preview.disabled=false;}};
  const validate=document.createElement('button');validate.type='button';validate.className='btn btn-claro';validate.textContent='Conferir dados sem transmitir';validate.id='fiscalValidate';$f('modalAcoes').insertBefore(validate,$f('modalAcoes').lastElementChild);validate.onclick=async()=>{if(!$f('fiscalNfeForm').reportValidity())return;validate.disabled=true;try{await apiPost('/api/fiscal/validar',{kind:'NFE',source_id:id,fiscal:readProfile()});$f('fiscalNfeStatus').textContent='Campos e estrutura conferidos. Nenhuma nota foi transmitida.';}catch(error){$f('fiscalNfeStatus').textContent=error.message;}finally{validate.disabled=false;}};
  const form=$f('fiscalNfeForm');
  let busy=false;
  form.onsubmit=async event=>{
   event.preventDefault();
   if(busy||!form.isConnected||preview.disabled||validate.disabled||!form.reportValidity())return;
   const output=$f('fiscalNfeStatus'),environment=Number($f('fiscalEnvironment').value);
   if(environment===1&&!confirm('Emitir uma NOTA FISCAL REAL para '+draft.dest.nome+'? Confira os dados antes de confirmar.'))return;
   busy=true;
   let sent=false;
   const controls=[...form.elements,...$f('modalAcoes').querySelectorAll('button')].filter(el=>!el.disabled);
   try{
    const profile=readProfile();
    controls.forEach(el=>el.disabled=true);
    form.setAttribute('aria-busy','true');
    output.textContent='Salvando a conferência…';
    await apiPost('/api/rascunho/'+id,{fiscal:profile});
    if(!form.isConnected||!$f('modalFundo').classList.contains('aberto'))return;
    output.textContent='Assinando e transmitindo. Aguarde a confirmação do Fisco…';
    sent=true;
    const doc=await apiPost('/api/fiscal/emitir',{kind:'NFE',source_id:id,environment,fiscal:profile});
    if(!form.isConnected)return;
    if(!isSameNFe(doc,id,environment))throw Error('A resposta não identifica a NF-e desta operação.');
    if(finalized(doc)||inProgress(doc)){showNFeOutcome(id,environment,doc);return;}
    output.innerHTML=result(doc);cfgCache=null;
    output.scrollIntoView?.({block:'center'});
   }catch(error){
    // Read-only reconciliation. A closed draft or a lost response never retries the POST.
    let current,lookupFailed=false;
    try{current=await findNFe(id,environment);}catch{lookupFailed=true;}
    if(!form.isConnected)return;
    if(finalized(current)||inProgress(current)||(sent&&(lookupFailed||(!current&&!(error.status>=400&&error.status<500))))){
     showNFeOutcome(id,environment,current);return;
    }
    output.textContent=error.message;
    output.scrollIntoView?.({block:'center'});
   }finally{
    busy=false;
    if(form.isConnected){
     controls.forEach(el=>el.disabled=false);
     form.removeAttribute('aria-busy');
    }
   }
  };
 }
 window.olvEmitirNFe=id=>openNFe(id).catch(error=>alert(error.message));
 // The wizard opens the fiscal review. Downloading a PDF is optional; only the
 // reviewed form below can request a signature and transmission.
 window.olvRefreshEmissionAction=async function(){
  const button=$f('btnTransmitir'),status=$f('devEmissionStatus');if(!button)return;
  button.disabled=true;button.style.opacity='';
  if(status)status.textContent='Verificando permissão de emissão…';
  try{const cfg=await config();if(!button.isConnected)return;
   button.disabled=!cfg.canEmit||!!(dev.preparando||dev.gerando||dev.abrindoConferencia||!dev.token);
   if(status)status.textContent=!cfg.canEmit?'Seu usuário não tem permissão de emissão fiscal.':dev.abrindoConferencia?'Abrindo conferência fiscal…':'Emitir nota fiscal abre a conferência de tributação e IBS/CBS. A transmissão exige sua confirmação na próxima tela.';
  }catch(error){if(!button.isConnected)return;button.disabled=false;if(status)status.textContent='Não foi possível verificar a permissão. Toque em Emitir nota fiscal para tentar novamente: '+error.message;}
 };
 devTransmitir=async function(){
  if(dev.preparando||dev.gerando||dev.abrindoConferencia)return;
  dev.abrindoConferencia=true;window.olvRefreshEmissionAction();let failure='';
  try{
   const cfg=await config(true);if(!cfg.canEmit)throw Error('Seu usuário não tem permissão de emissão fiscal.');
   if(!dev.token)throw Error('Prepare e confira os dados da nota antes de continuar.');
   await devAplicarNumeracao();
   const saved=await apiPost('/api/devolucao/salvar-rascunho',{token:dev.token});
   if(!saved?.rascunho_id)throw Error('O servidor não confirmou o rascunho para conferência.');
   dev.rascunho_id=saved.rascunho_id;
   await openNFe(dev.rascunho_id);
  }catch(error){failure=error.message;}
  finally{dev.abrindoConferencia=false;await window.olvRefreshEmissionAction();if(failure){const status=$f('devEmissionStatus');if(status)status.textContent=failure;else alert(failure);}}
 };
 const originalDrafts=carregarRascunhos;carregarRascunhos=async function(){await originalDrafts();const cfg=await config();if(!cfg.canEmit)return;document.querySelectorAll('#tabelaRascunhos tbody tr').forEach(row=>{const id=row.getAttribute('onclick')?.match(/saida',([0-9]+)/)?.[1];if(!id)return;const button=document.createElement('button');button.className='btn btn-claro';button.textContent='Emitir NF-e';button.onclick=event=>{event.stopPropagation();window.olvEmitirNFe(Number(id));};const actions=row.querySelector('.rascunho-acoes')||row.lastElementChild;actions.insertBefore(button,actions.querySelector('.excluir-rascunho'));});};
 paginas['fiscal-emissao']=async function(){
  const page=$f('pagina');page.innerHTML='<div class="painel"><div class="vazio">Carregando emissão fiscal…</div></div>';
  try{const [cfg,data]=await Promise.all([config(true),api('/api/fiscal/documentos')]);
   const docs=data.documentos.filter(doc=>!cfg.config.productionEnabled||showHomologation||doc.environment===1);page.innerHTML=`<div class="topo"><div><h1>Emissão fiscal RHCS</h1><p>NF-e / NFS-e · conexão direta com os serviços oficiais</p></div><div class="topo-acoes"><button class="btn btn-claro" onclick="irPara('vendas')">Emitir venda</button><button class="btn" onclick="irPara('servicos')">Notas de serviço</button></div></div><div class="painel"><div class="modal-corpo"><p class="portal-note">${cfg.config.productionEnabled?'Produção habilitada para os tipos de documento aprovados em homologação.':'Ambiente de homologação disponível. A produção exige teste aprovado e conferência de série e numeração.'}${cfg.config.productionEnabled&&!cfg.homologation.NFSE?'<br>NFS-e real bloqueada: falta autorização de teste em homologação.':''}<br>Certificado: ${cfg.certificate?'válido até '+e(cfg.certificate.vencimento):'ainda não cadastrado'}.</p>${cfg.administrator?`<div class="acoes" style="justify-content:flex-start"><button class="btn btn-claro" id="fiscalPreview">Conferir formulário IBS/CBS em homologação</button><button class="btn" data-selftest="NFE">Testar emissão de NF-e em homologação</button><button class="btn" data-selftest="NFSE">Testar emissão de NFS-e em homologação</button><button class="btn btn-claro" id="fiscalParams">Testar conexão NFS-e em homologação</button><button class="btn btn-claro" id="fiscalParamsProduction">Consultar convênio NFS-e em produção</button></div><p id="fiscalTestStatus" role="status"></p><details><summary>Configuração de produção</summary><form id="fiscalConfigForm"><div class="portal-form">${input('Série da NF-e','productionNfeSeries',cfg.config.NFE.series,'type="number" min="0" max="889" required')}${input('Próximo número inicial da NF-e','productionNfeStart',cfg.config.NFE.start,'type="number" min="1" required')}${input('Série própria da DPS / NFS-e','productionNfseSeries',cfg.config.NFSE.series,'type="number" min="1" max="49999" required')}${input('Número inicial da DPS em série nova','productionNfseStart',cfg.config.NFSE.start,'type="number" min="1" required')}</div><p>Homologação: NF-e ${cfg.homologation.NFE?'aprovada':'pendente'} · NFS-e ${cfg.homologation.NFSE?'aprovada':'pendente'}.</p><label style="display:block;margin:12px 0"><input id="productionReviewed" type="checkbox" ${cfg.config.reviewed?'checked':''}> Conferi as séries, numeração inicial e regras fiscais da RH Comércio.</label><label style="display:block;margin:12px 0"><input id="productionEnabled" type="checkbox" ${cfg.config.productionEnabled?'checked':''}> Habilitar emissão em produção para os tipos já aprovados em homologação.</label><button class="btn" type="submit">Salvar configuração fiscal</button><p id="fiscalConfigStatus" role="status"></p></form></details>`:''}</div></div><div class="painel" style="margin-top:16px"><h2>Documentos fiscais acompanhados pelo portal</h2><label style="display:block;margin:12px 16px"><input id="fiscalShowHomologation" type="checkbox" ${showHomologation?'checked':''}> Incluir testes de homologação</label><div class="modal-corpo">${docs.length?'<div style="overflow:auto"><table><thead><tr><th>Documento</th><th>Ambiente</th><th>Número / série</th><th>Situação</th><th>Protocolo / número autorizado</th><th></th></tr></thead><tbody>'+docs.map(doc=>`<tr><td>${e(doc.kind)}</td><td>${doc.environment===2?'HOMOLOGAÇÃO':'PRODUÇÃO'}</td><td>${e(doc.number)} / ${e(doc.series)}</td><td>${e(doc.status)}${doc.last_error?'<br>'+e(doc.last_error.code)+' — '+e(doc.last_error.message)+(doc.last_error.details?.[0]?.Complemento?'<br>'+e(doc.last_error.details[0].Complemento):''):''}</td><td>${e(doc.protocol||'')}</td><td>${links(doc)} ${cfg.canEmit&&doc.status==='REJEITADO'?`<button class="btn btn-claro" data-revalidate="${doc.id}" data-environment="${doc.environment}">Revalidar e transmitir</button>`:''} ${cfg.canEmit&&!['AUTORIZADO','CANCELADO'].includes(doc.status)?`<button class="btn btn-claro" data-query="${doc.id}">Consultar</button>`:''}${cfg.canEmit&&doc.status==='INCERTO'&&['217','DPS_NAO_LOCALIZADA'].includes(doc.last_error?.code)?`<button class="btn btn-claro" data-resend="${doc.id}">Reenviar mesmo XML</button>`:''}</td></tr>`).join('')+'</tbody></table></div>':'<p>Nenhum documento transmitido pelo portal.</p>'}</div></div>`;
   $f('fiscalShowHomologation').onchange=async event=>{showHomologation=event.target.checked;await paginas['fiscal-emissao']();};
   if($f('fiscalPreview'))$f('fiscalPreview').onclick=async event=>{const button=event.currentTarget;button.disabled=true;try{const draft=await apiPost('/api/fiscal/autoteste',{kind:'NFE',previewOnly:true});await openNFe(draft.id);$f('fiscalTestStatus').textContent='Exemplo fictício exclusivo de homologação. Nenhuma nota foi transmitida.';}catch(error){$f('fiscalTestStatus').textContent=error.message;}finally{button.disabled=false;}};
   page.querySelectorAll('[data-selftest]').forEach(button=>button.onclick=async()=>{page.querySelectorAll('[data-selftest]').forEach(b=>b.disabled=true);const output=$f('fiscalTestStatus');output.textContent='Emitindo documento fictício em homologação, sem valor fiscal…';try{const doc=await apiPost('/api/fiscal/autoteste',{kind:button.dataset.selftest});output.innerHTML=result(doc);cfgCache=null;}catch(error){output.textContent=error.message;}finally{page.querySelectorAll('[data-selftest]').forEach(b=>b.disabled=b.dataset.selftest==='NFSE'&&!cfg.nfseTransportReady);}});
   page.querySelectorAll('[data-query]').forEach(button=>button.onclick=async()=>{button.disabled=true;try{await apiPost('/api/fiscal/documentos/'+button.dataset.query+'/consultar',{});await paginas['fiscal-emissao']();}catch(error){alert(error.message);button.disabled=false;}});
   page.querySelectorAll('[data-resend]').forEach(button=>button.onclick=async()=>{if(!confirm('Reenviar exatamente o mesmo XML, com a mesma chave e numeração, após a consulta que não localizou o documento?'))return;button.disabled=true;try{await apiPost('/api/fiscal/documentos/'+button.dataset.resend+'/reenviar',{confirmar:true});await paginas['fiscal-emissao']();}catch(error){alert(error.message);button.disabled=false;}});
   if(cfg.administrator){if(!cfg.productionReady){$f('productionEnabled').disabled=true;$f('fiscalConfigStatus').textContent='A liberação de produção depende da conclusão dos testes técnicos de emissão.';}$f('fiscalParams').onclick=async()=>{try{const r=await api('/api/fiscal/parametros-nfse');$f('fiscalTestStatus').innerHTML='<pre style="white-space:pre-wrap">'+e(JSON.stringify(r,null,2))+'</pre>';}catch(error){$f('fiscalTestStatus').textContent=error.message;}};
    $f('fiscalConfigForm').onsubmit=async event=>{event.preventDefault();const button=event.submitter;button.disabled=true;try{await apiPost('/api/fiscal/config',{reviewed:$f('productionReviewed').checked,productionEnabled:$f('productionEnabled').checked,NFE:{series:Number($f('productionNfeSeries').value),start:Number($f('productionNfeStart').value)},NFSE:{series:Number($f('productionNfseSeries').value),start:Number($f('productionNfseStart').value)}});cfgCache=null;$f('fiscalConfigStatus').textContent='Configuração fiscal salva.';}catch(error){$f('fiscalConfigStatus').textContent=error.message;}finally{button.disabled=false;}};
   }
   page.querySelectorAll('[data-revalidate]').forEach(button=>button.onclick=async()=>{const production=button.dataset.environment==='1';if(production&&!confirm('Revalidar e transmitir a NOTA REAL após a correção da rejeição?'))return;button.disabled=true;try{await apiPost('/api/fiscal/documentos/'+button.dataset.revalidate+'/revalidar',{confirmar:production});await paginas['fiscal-emissao']();}catch(error){alert(error.message);button.disabled=false;}});
   if(cfg.administrator)$f('fiscalParamsProduction').onclick=async()=>{const output=$f('fiscalTestStatus');output.textContent='Consultando convênio em produção, sem emitir nota…';try{const r=await api('/api/fiscal/parametros-nfse?ambiente=1');output.innerHTML='<b>Convênio em PRODUÇÃO (consulta sem emissão)</b><pre style="white-space:pre-wrap">'+e(JSON.stringify(r,null,2))+'</pre>';}catch(error){output.textContent=error.message;}};
   if(cfg.administrator&&!cfg.nfseTransportReady){page.querySelector('[data-selftest="NFSE"]').disabled=true;$f('fiscalParams').disabled=true;$f('fiscalTestStatus').textContent='A conexão de NFS-e Nacional está em configuração. A homologação de NF-e está disponível.';}
  }catch(error){page.innerHTML='<div class="portal-note">'+e(error.message)+'</div>';}
 };
 paginas.servicos=async function(){
  const page=$f('pagina');page.innerHTML='<div class="painel"><div class="vazio">Carregando serviços…</div></div>';
  try{const [cfg,company]=await Promise.all([config(true),api('/api/empresa-config')]);let editingId=null,rows=[];
   page.innerHTML=`<div class="topo"><div><h1>Notas de serviço</h1><p>NFS-e Nacional · RH Comércio</p></div></div><div class="painel"><div class="modal-corpo"><form id="nfseForm"><div class="portal-form">${input('Tomador do serviço','nfseName','','required maxlength="150"')}${input('CPF / CNPJ do tomador','nfseDocument','','required maxlength="24"')}${input('Código de tributação nacional (6 dígitos)','nfseCode','','required pattern="[0-9]{6}"')}${input('NBS (quando aplicável)','nfseNbs','','maxlength="9"')}${input('Competência','nfseDate',today(),'type="date" required')}${input('Valor do serviço (R$)','nfseValue','','type="number" min="0.01" step="0.01" required')}${input('Percentual aproximado de tributos do Simples (%)','nfsePercent','','type="number" min="0" max="100" step="0.01" required')}${select('Regime de apuração','nfseRegime',[['1','Tributos federais e ISS pelo Simples'],['2','Federais pelo Simples e ISS fora do Simples'],['3','Tributos fora do Simples']],'1')}${select('Retenção do ISS','nfseRetention',[['1','Sem retenção'],['2','Retido pelo tomador'],['3','Retido pelo intermediário']],'1')}${input('Alíquota do ISS, se exigida (%)','nfseIss','','type="number" min="0" max="5" step="0.01"')}${input('Código IBGE do local da prestação','nfseMunicipality',company.codmun,'required pattern="[0-9]{7}"')}${mode(cfg,'NFSE')}<label class="campo wide">Descrição do serviço<textarea id="nfseDescription" rows="4" maxlength="2000" required></textarea></label></div><div class="acoes"><button type="submit" class="btn">Salvar rascunho</button><button type="button" class="btn btn-claro" id="nfseNew">Novo serviço</button>${cfg.canEmit?'<button type="button" class="btn" id="nfseEmit">Assinar e transmitir NFS-e</button>':''}</div><p id="nfseStatus" role="status"></p></form></div></div><div class="painel" style="margin-top:16px"><h2>Rascunhos de serviço</h2><div class="modal-corpo" id="nfseDrafts"></div></div>`;
   const mapping={nfseName:'destinatario',nfseDocument:'documento',nfseCode:'codigoServico',nfseNbs:'nbs',nfseDate:'competencia',nfseValue:'valor',nfsePercent:'percentualSimples',nfseRegime:'regimeApuracao',nfseRetention:'retencaoISS',nfseIss:'aliquotaISS',nfseMunicipality:'municipioPrestacao',nfseDescription:'descricao'};
   const render=async()=>{rows=(await api('/api/servicos/rascunhos')).rascunhos.filter(d=>!d.onlyHomologation&&d.status==='RASCUNHO');$f('nfseDrafts').innerHTML=rows.length?'<table><thead><tr><th>Tomador</th><th>Serviço</th><th>Valor</th><th></th></tr></thead><tbody>'+rows.map(d=>`<tr><td>${e(d.destinatario)}</td><td>${e(d.descricao)}</td><td>${fmtMoeda(d.valor)}</td><td><button type="button" class="btn btn-claro" data-edit-nfse="${e(d.id)}">Editar</button></td></tr>`).join('')+'</tbody></table>':'<p>Nenhum rascunho de serviço.</p>';};
   const save=async()=>{if(!$f('nfseForm').reportValidity())throw Error('Confira os campos obrigatórios do serviço.');const body={id:editingId,...Object.fromEntries(Object.entries(mapping).map(([id,key])=>[key,$f(id).value]))};const result=await apiPost('/api/servicos/rascunhos',body);editingId=result.id;await render();return result.id;};
   $f('nfseForm').onsubmit=async event=>{event.preventDefault();event.submitter.disabled=true;try{await save();$f('nfseStatus').textContent='Rascunho de serviço salvo.';}catch(error){$f('nfseStatus').textContent=error.message;}finally{event.submitter.disabled=false;}};
   $f('nfseNew').onclick=()=>{editingId=null;$f('nfseForm').reset();$f('nfseStatus').textContent='';};
   $f('nfseDrafts').onclick=event=>{const button=event.target.closest('[data-edit-nfse]');if(!button)return;const row=rows.find(r=>r.id===button.dataset.editNfse);editingId=row.id;for(const [id,key]of Object.entries(mapping))$f(id).value=row[key]??'';$f('nfseName').focus();};
   if(cfg.canEmit)$f('nfseEmit').onclick=async event=>{const button=event.currentTarget;button.disabled=true;try{const id=await save(),env=Number($f('fiscalEnvironment').value);if(!confirm(env===1?'Emitir uma NFS-e REAL para '+$f('nfseName').value+'?':'Transmitir esta DPS em homologação, sem valor fiscal?'))return;$f('nfseStatus').textContent='Assinando e transmitindo…';const doc=await apiPost('/api/fiscal/emitir',{kind:'NFSE',source_id:id,environment:env});$f('nfseStatus').innerHTML=result(doc);cfgCache=null;}catch(error){$f('nfseStatus').textContent=error.message;}finally{button.disabled=false;}};
   await render();
  }catch(error){page.innerHTML='<div class="portal-note">'+e(error.message)+'</div>';}
 };
})();
