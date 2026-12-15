(function(){
  'use strict';
  let running=false;
  enviarXmls=async function(files){
    const selected=Array.from(files||[]),preview=document.getElementById('previewXml'),input=document.getElementById('arqXml');
    if(running||!selected.length||!preview)return;
    running=true;preview.replaceChildren();preview.setAttribute('aria-live','polite');
    try{
      for(const file of selected){
        if(!preview.isConnected)break;
        const panel=document.createElement('div');panel.className='painel';panel.style.cssText='padding:16px;margin-bottom:14px';
        panel.setAttribute('role','status');panel.textContent='Analisando XML: '+file.name+'…';preview.appendChild(panel);
        try{
          if(!/\.xml$/i.test(file.name))throw Error('Selecione um arquivo XML de NF-e.');
          const form=new FormData();form.append('arquivo',file);
          const response=await requisicaoComPrazo('/api/importar-xml?empresa='+encodeURIComponent(empresaAtual),{method:'POST',body:form},90000);
          const data=await respostaApi(response);
          if(!Array.isArray(data.itens)||!data.token)throw Error('A análise do XML retornou dados incompletos. Tente novamente.');
          const warnings=Array.isArray(data.avisos)?data.avisos:[],canImport=!data.duplicada&&data.dest_ok;
          panel.id='prev_'+data.token;
          panel.innerHTML=`<h2>NF ${esc(data.numero)}/${esc(data.serie)} — ${esc(data.emitente)} <span class="badge ${data.duplicada?'b-cancelada':'b-autorizada'}">${data.duplicada?'Já lançada':'Pronta para lançar'}</span></h2>
            <div class="modal-corpo"><div class="info-grid">
            <div class="info-item"><div class="k">Data de emissão</div><div class="v">${esc(data.data)}</div></div>
            <div class="info-item"><div class="k">CNPJ emitente</div><div class="v mono">${esc(data.cnpj_emitente||data.cnpj)}</div></div>
            <div class="info-item"><div class="k">Valor total</div><div class="v">${fmtMoeda(data.valor)}</div></div>
            <div class="info-item"><div class="k">CFOP de entrada</div><div class="v">${esc(data.cfop_entrada||data.cfop)}</div></div>
            <div class="info-item"><div class="k">Natureza</div><div class="v">${esc(data.natureza)}</div></div>
            <div class="info-item"><div class="k">Transportadora</div><div class="v">${esc(data.transportadora||'—')}</div></div></div>
            ${warnings.map(w=>`<p>${esc(w)}</p>`).join('')}
            <div class="secao" style="margin-top:14px"><h4>Itens (${data.itens.length})</h4>
            <table><thead><tr><th>Código</th><th>Descrição</th><th>NCM</th><th>Qtde</th><th>V. unit</th><th>V. total</th></tr></thead><tbody>
            ${data.itens.map(i=>`<tr><td class="mono">${esc(i.codigo)}</td><td>${esc(i.descricao)}</td><td>${esc(i.ncm)}</td><td>${Number(i.quantidade).toLocaleString('pt-BR')}</td><td>${fmtMoeda(i.vlr_unit)}</td><td>${fmtMoeda(i.vlr_total)}</td></tr>`).join('')}
            </tbody></table></div></div><div class="acoes"><button class="btn ${canImport?'':'btn-claro'}" ${canImport?'':'disabled'}>${canImport?'Confirmar lançamento':'Não é possível lançar'}</button></div>`;
          if(canImport)panel.querySelector('button').addEventListener('click',async event=>{
            const button=event.currentTarget;if(button.disabled)return;button.disabled=true;button.textContent='Confirmando lançamento…';
            try{await confirmarImport(data.token,data.numero);}
            finally{if(button.isConnected){button.disabled=false;button.textContent='Confirmar lançamento';}}
          });
        }catch(error){panel.style.borderLeft='4px solid var(--vermelho)';panel.textContent=file.name+' — '+error.message;}
      }
    }finally{running=false;if(input)input.value='';}
  };
})();
