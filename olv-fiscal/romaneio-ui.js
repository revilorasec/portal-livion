(function(){
 'use strict';
 paginas.romaneio=async function(){await cancelarReservaTemporaria();devImportarRomaneio();};
 const importedItems=devPassoItensImportados;devPassoItensImportados=async function(){await importedItems();const numbering=await api('/api/devolucao/proxima'),today=new Date().toLocaleDateString('sv-SE',{timeZone:'America/Sao_Paulo'});document.getElementById('impNumero').value=numbering.proxima_nfe;document.getElementById('impSerie').value=numbering.serie;if(!dev.data_emissao)document.getElementById('impDataEmi').value=today;if(!dev.data_saida)document.getElementById('impDataSai').value=today;};
})();
