(function(){
  'use strict';
  const endpoint='/api/fiscal/onedrive/';
  const title='Enviar para o OneDrive';
  const element=(tag,text,cls)=>{
    const el=document.createElement(tag);
    if(text)el.textContent=text;
    if(cls)el.className=cls;
    return el;
  };
  const button=(text,action,secondary=false)=>{
    const el=element('button',text,'btn'+(secondary?' btn-claro':''));
    el.type='button';el.onclick=action;
    return el;
  };
  function describe(result){
    if(result.estado==='ok')return 'OneDrive · '+result.pasta+' — '+result.arquivos.join(' e ')+' · Envio conferido.';
    if(result.estado==='erro')return (result.aviso||'Não foi possível confirmar o envio.')+' Use o botão do OneDrive para tentar novamente.';
    return 'Enviando ao OneDrive…';
  }
  async function follow(key,element,show){
    for(let i=0;i<30;i++){
      await new Promise(resolve=>setTimeout(resolve,i<2?1500:4000));
      if(!element.isConnected)return;
      try{
        const result=await api(endpoint+'situacao?chave='+encodeURIComponent(key));
        if(!element.isConnected)return;
        if(['ok','erro'].includes(result.estado)){show(result);return;}
      }catch{break;}
    }
    if(element.isConnected)show({estado:'erro',aviso:'O envio ao OneDrive ainda não foi confirmado.'});
  }
  function send(request){
    if(document.getElementById('olvDriveDialog'))return;
    const dialog=element('dialog'),heading=element('h2',title);
    dialog.id='olvDriveDialog';
    heading.id='olvDriveTitle';
    dialog.setAttribute('aria-labelledby',heading.id);
    dialog.style.cssText='margin:auto;box-sizing:border-box;width:min(510px,94vw);max-height:90dvh;overflow:auto;background:var(--branco,#fff);color:inherit;border:var(--borda);border-radius:14px;padding:20px;box-shadow:0 12px 60px #0003;overflow-wrap:anywhere';
    const message=element('p'),body=element('div'),actions=element('div');
    message.style.cssText='line-height:1.55;margin:14px 0';
    message.setAttribute('role','status');
    actions.style.cssText='display:flex;flex-wrap:wrap;justify-content:flex-end;gap:10px;margin-top:20px';
    const close=button('Fechar',()=>dialog.close(),true);
    const subtitle=element('p',request.rascunho?'Rascunho em PDF · Sem valor fiscal':'DANFE e XML autorizado · Nenhuma retransmissão à SEFAZ');
    subtitle.style.cssText='margin:8px 0;font-size:13px';
    dialog.append(heading,subtitle,message,body,actions);
    dialog.addEventListener('close',()=>dialog.remove(),{once:true});
    document.body.appendChild(dialog);
    dialog.showModal();

    function show(result){
      message.textContent=describe(result);
      actions.replaceChildren(close);
      if(result.estado==='erro')actions.append(button('Tentar novamente',()=>run()));
      if(result.estado==='enviando'&&request.chave)follow(request.chave,dialog,show);
    }
    function choose(folders){
      message.textContent=folders.length?'Este documento não tem pasta vinculada. Selecione a pasta da nota na Expedição da RH Comércio.':'Não há pastas disponíveis na Expedição da RH Comércio.';
      if(!folders.length)return;
      const input=element('input'),select=element('select'),chosen=element('p');
      input.type='search';input.placeholder='Buscar pasta por número ou nome';
      input.setAttribute('aria-label','Buscar pasta');
      select.setAttribute('aria-label','Pasta de destino');
      for(const el of [input,select])el.style.cssText='width:100%;min-width:0;min-height:46px;margin:4px 0;font-size:16px';
      chosen.style.marginTop='12px';
      const confirm=button('Enviar para esta pasta',()=>{
        if(select.value)run({pasta:select.value,nomePasta:select.selectedOptions[0].textContent});
      });
      const update=()=>{
        confirm.disabled=!select.value;
        chosen.textContent=select.value?'Destino · '+select.selectedOptions[0].textContent:'';
      };
      const filter=()=>{
        const hits=folders.filter(f=>f.nome.toLocaleLowerCase('pt-BR').includes(input.value.trim().toLocaleLowerCase('pt-BR')));
        select.replaceChildren(new Option(hits.length?'Escolha a pasta…':'Nenhuma pasta encontrada',''));
        for(const f of hits)select.append(new Option(f.nome,f.id));
        update();
      };
      input.oninput=filter;select.onchange=update;filter();
      body.append(input,select,chosen);
      actions.append(confirm);
    }
    async function run(destination={}){
      body.replaceChildren();
      actions.replaceChildren(close);
      message.textContent='Conferindo o documento e a pasta do OneDrive…';
      try{
        const result=await apiPost(endpoint+'enviar',{...request,...destination});
        if(!dialog.isConnected||!dialog.open)return;
        if(result.estado==='escolher')choose(result.pastas);
        else show(result);
      }catch(error){if(dialog.isConnected)show({estado:'erro',aviso:error.message});}
    }
    run();
  }
  function outcome(panel,doc){
    const key=doc.access_key,bar=panel.querySelector('.nfe-downloads');
    if(!bar||!/^\d{44}$/.test(key))return;
    const text=element('p'),action=button(title,()=>send({chave:key}),true);
    text.setAttribute('role','status');
    text.style.overflowWrap='anywhere';
    bar.append(action);bar.after(text);
    const show=result=>{
      action.disabled=result.estado==='enviando';
      text.textContent=describe(result);
      text.className=result.estado==='erro'?'aviso-leitura':'nfe-ajuda';
    };
    if(doc.onedrive){
      show(doc.onedrive);
      if(action.disabled)follow(key,panel,show);
    }else{
      api(endpoint+'situacao?chave='+key).then(result=>{
        if(!panel.isConnected||result.estado==='pendente')return;
        show(result);
        if(action.disabled)follow(key,panel,show);
      }).catch(()=>{});
    }
  }
  window.olvDrive={send,outcome};
})();
