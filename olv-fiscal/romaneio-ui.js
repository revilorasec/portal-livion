(function(){
 'use strict';
 paginas.romaneio=async function(){await cancelarReservaTemporaria();devImportarRomaneio();};
 const dashboard=pgDashboard;pgDashboard=async function(){await dashboard();const top=document.querySelector('#pagina .topo');if(top&&(SESSAO.admin||SESSAO.permissoes?.emitir)){const button=document.createElement('button');button.type='button';button.className='btn';button.textContent='📎 Anexar romaneio';button.onclick=()=>irPara('romaneio');top.appendChild(button);}};paginas.dashboard=pgDashboard;
})();
