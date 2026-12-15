(function(){
  'use strict';
  let loading=false,current=null;
  const safeName=value=>String(value||'OLV_RHCS_arquivo').replace(/[\\/\x00-\x1f\x7f]/g,'_').slice(0,180);
  const mobile=()=>navigator.userAgentData?.mobile===true||/Android|iPhone|iPad|iPod/i.test(navigator.userAgent)||window.matchMedia?.('(pointer:coarse)').matches===true;
  const supported=file=>{try{return typeof navigator.share==='function'&&typeof navigator.canShare==='function'&&navigator.canShare({files:[file]});}catch{return false;}};
  function status(message){let el=document.getElementById('portalDownloadStatus');if(!el){el=document.createElement('p');el.id='portalDownloadStatus';el.setAttribute('role','status');document.body.appendChild(el);}el.textContent=message;return el;}
  function save(file){const url=URL.createObjectURL(file),link=document.createElement('a');link.href=url;link.download=file.name;document.body.appendChild(link);link.click();link.remove();setTimeout(()=>URL.revokeObjectURL(url),60000);status('Arquivo preparado para salvar: '+file.name);}
  function panel(){let el=document.getElementById('painelArquivoFiscal');if(el)return el;el=document.createElement('dialog');el.id='painelArquivoFiscal';el.setAttribute('aria-labelledby','arquivoFiscalTitulo');el.innerHTML='<div class="arquivo-fiscal-topo"><h2 id="arquivoFiscalTitulo">Arquivo pronto</h2><button type="button" class="btn btn-claro" data-file-close aria-label="Fechar opções do arquivo">Fechar</button></div><p class="arquivo-fiscal-nome"></p><p class="arquivo-fiscal-status" role="status" aria-live="polite"></p><div class="arquivo-fiscal-acoes"><button type="button" class="btn" data-file-share>Compartilhar arquivo</button><button type="button" class="btn btn-claro" data-file-save>Salvar cópia</button></div>';document.body.appendChild(el);
    el.querySelector('[data-file-close]').onclick=()=>{if(typeof el.close==='function')el.close();else{el.removeAttribute('open');current=null;}};
    el.addEventListener('close',()=>{if(!current?.sharing)current=null;});
    el.querySelector('[data-file-share]').onclick=()=>shareCurrent();
    el.querySelector('[data-file-save]').onclick=()=>{if(current)save(current.file);};return el;
  }
  async function shareCurrent(){
    const state=current;if(!state||state.sharing||!supported(state.file))return;
    const el=panel(),button=el.querySelector('[data-file-share]'),message=el.querySelector('.arquivo-fiscal-status');state.sharing=true;button.disabled=true;
    try{
      // Invoke immediately from the tap. No fetch or await before navigator.share.
      const task=navigator.share({files:[state.file],title:state.file.name});
      await task;message.textContent='Arquivo entregue ao aplicativo escolhido.';status('Compartilhamento concluído: '+state.file.name);
    }catch(error){
      message.textContent=error.name==='AbortError'?'Compartilhamento cancelado. O arquivo continua disponível.':'Não foi possível abrir o compartilhamento. Toque novamente em Compartilhar ou salve uma cópia.';
    }finally{state.sharing=false;button.disabled=false;if(!el.hasAttribute('open')&&current===state)current=null;}
  }
  async function deliver(file){
    if(!mobile()){save(file);return {action:'download',name:file.name};}
    const el=panel(),canShare=supported(file);current={file,sharing:false};el.querySelector('.arquivo-fiscal-nome').textContent=file.name;el.querySelector('[data-file-share]').hidden=!canShare;
    el.querySelector('.arquivo-fiscal-status').textContent=canShare?'Compartilhe por WhatsApp, e-mail ou outro aplicativo instalado.':/\.xml$/i.test(file.name)?'Este navegador não permite compartilhar XML diretamente. Salve o XML original e use Compartilhar no app Arquivos do Android.':'O compartilhamento deste arquivo não está disponível neste navegador. Salve uma cópia e compartilhe pelo app Arquivos.';
    if(!el.hasAttribute('open')){if(typeof el.showModal==='function')el.showModal();else el.setAttribute('open','');}
    if(canShare&&navigator.userActivation?.isActive)await shareCurrent();
    return {action:'ready',name:file.name,canShare};
  }
  async function download(url,preferredName){
    if(loading){status('Preparando o arquivo. Aguarde…');return {action:'busy'};}
    if(current?.sharing){status('Conclua o compartilhamento atual antes de abrir outro arquivo.');return {action:'busy'};}
    loading=true;status('Preparando arquivo…');
    try{
      const response=await window.fetch(url);if(!response.ok){let error;try{error=await response.json();}catch{}throw Error(error?.erro||'Arquivo indisponível. Tente novamente.');}
      const disposition=response.headers.get('Content-Disposition')||'';let name=preferredName||disposition.match(/filename\*=UTF-8''([^;]+)/i)?.[1]||disposition.match(/filename="([^"]+)"/i)?.[1];try{name=decodeURIComponent(name||'');}catch{}
      const type=(response.headers.get('Content-Type')||'').split(';')[0].trim(),blob=await response.blob(),extension=type.includes('pdf')?'pdf':type.includes('xml')?'xml':null;
      const file=new File([blob],safeName(name||(extension?'OLV_RHCS.'+extension:'OLV_RHCS_arquivo')),{type:type||blob.type||'application/octet-stream'});
      return await deliver(file);
    }catch(error){status(error.message);throw error;}finally{loading=false;}
  }
  window.olvFileDelivery={download,deliver};
})();
