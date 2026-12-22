(function(){
 'use strict';
 window.devImportarOneDrive=async function(){
   const state=dev={modo:'romaneio'};
   $('#pagina').innerHTML=`<div class="topo"><div><h1>Importar do OneDrive</h1>
     <p>Expedição da RH Comércio · Escolha uma pasta para conferir o romaneio.</p></div></div>
     <div id="romDrive" class="painel" style="overflow-wrap:anywhere">
       <div class="modal-corpo">
         <div id="romDriveStatus" role="status" aria-live="polite">Buscando pastas com o prefixo (EMITIR RASCUNHO)…</div>
         <div id="romDriveLista" style="display:grid;gap:12px;margin-top:14px;grid-template-columns:minmax(0,1fr)"></div>
       </div>
       <div class="acoes" style="flex-wrap:wrap">
         <button type="button" class="btn btn-claro" onclick="pgDevolucao()">Voltar</button>
         <button type="button" class="btn btn-claro" onclick="devImportarRomaneio()">Importar do dispositivo</button>
         <button type="button" id="romDriveAtualizar" class="btn" onclick="devImportarOneDrive()" disabled>Atualizar pastas</button>
       </div>
     </div>`;
   const list=$('#romDriveLista'),status=$('#romDriveStatus'),refresh=$('#romDriveAtualizar');
   const active=()=>state===dev&&list.isConnected;
   function message(text,warn=false){
     status.className=warn?'aviso-leitura':'';
     status.textContent=text;
   }
   function choice(name,action,click){
     const row=document.createElement('div');
     row.style.cssText='display:flex;flex-wrap:wrap;align-items:center;gap:12px;padding:14px;border:var(--borda);border-radius:8px';
     const label=document.createElement('strong');
     label.style.cssText='flex:1 1 260px;min-width:0';
     label.textContent=name;
     const button=document.createElement('button');
     button.type='button';
     button.className='btn btn-claro';
     button.style.minHeight='44px';
     button.textContent=action;
     button.setAttribute('aria-label',action+' — '+name);
     button.onclick=click;
     row.append(label,button);
     list.append(row);
   }
   const endpoint='/api/romaneio/onedrive';
   async function openFolder(folder){
     if(!active()||refresh.disabled)return;
     list.replaceChildren();
     refresh.disabled=true;
     message('Buscando o romaneio em '+folder.nome+'…');
     try{
       const {pasta,arquivos,indicioEmissao}=await api(endpoint+'?pasta='+encodeURIComponent(folder.id));
       if(!active())return;
       if(pasta!==folder.nome)throw new Error('A pasta mudou de nome. Atualize a lista.');
       if(!arquivos.length){
         message('Nenhuma planilha XLSX ou CSV encontrada diretamente em '+pasta+'.',true);
         return;
       }
       async function analyze(file){
         if(!active()||state.analisandoRomaneio)return;
         state.arquivoSelecionado={name:file.nome};
         state.oneDrive={pasta:folder.id,nomePasta:pasta,arquivo:file.id,versao:file.versao,conferido:indicioEmissao};
         list.querySelectorAll('button').forEach(b=>b.disabled=true);
         refresh.disabled=true;
         message('Analisando '+file.nome+'…');
         try{await devAnalisarRomaneio();}
         catch(error){if(active())message(error.message,true);}
         finally{
           if(active()){
             list.querySelectorAll('button').forEach(b=>b.disabled=false);
             refresh.disabled=false;
           }
         }
       }
       const warning='Há um PDF ou XML de NF-e nesta pasta. Confira em Notas emitidas se a devolução já foi feita antes de prosseguir. ';
       message((indicioEmissao?warning:'')+'Selecione a planilha de '+pasta+'.',indicioEmissao);
       for(const file of arquivos)choice(file.nome,'Conferir romaneio',()=>analyze(file));
       if(arquivos.length===1&&!indicioEmissao)await analyze(arquivos[0]);
     }catch(error){if(active())message(error.message,true);}
     finally{if(active())refresh.disabled=false;}
   }
   try{
     const {pastas}=await api(endpoint);
     if(!active())return;
     message(pastas.length?'Pastas com o prefixo (EMITIR RASCUNHO)':'Nenhuma pasta começa com (EMITIR RASCUNHO) na Expedição da RH Comércio.');
     for(const folder of pastas)choice(folder.nome,'Abrir pasta',()=>openFolder(folder));
   }catch(error){if(active())message(error.message,true);}
   finally{if(active())refresh.disabled=false;}
 };
 paginas.romaneio=async function(){await cancelarReservaTemporaria();devImportarRomaneio();};
 const importedItems=devPassoItensImportados;devPassoItensImportados=async function(){await importedItems();const numbering=await api('/api/devolucao/proxima'),today=new Date().toLocaleDateString('sv-SE',{timeZone:'America/Sao_Paulo'});document.getElementById('impNumero').value=numbering.proxima_nfe;document.getElementById('impSerie').value=numbering.serie;if(!dev.data_emissao)document.getElementById('impDataEmi').value=today;if(!dev.data_saida)document.getElementById('impDataSai').value=today;};
})();
