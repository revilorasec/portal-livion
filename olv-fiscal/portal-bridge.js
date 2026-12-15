(function(){
  'use strict';
  const nativeFetch=window.fetch.bind(window),API='https://kvfjjtkwxxbvzlicwnrz.supabase.co/functions/v1/olv-fiscal-hml-api/windows';
  async function token(force=false){
    let broker;try{broker=window.parent!==window&&window.parent.__PORTAL_GET_TOKEN__;}catch{}
    if(typeof broker!=='function')throw Error('Abra o OLV Fiscal RHCS pelo Portal Livion para usar sua conta Microsoft.');
    return broker(force);
  }
  window.fetch=async function(input,options={}){
    const original=new URL(typeof input==='string'?input:input.url,location.href);
    if(original.origin!==location.origin||!original.pathname.startsWith('/api/'))return nativeFetch(input,options);
    try{
      const target=new URL(API+original.pathname+original.search);target.searchParams.set('company','RHCS');
      const headers=new Headers(options.headers||(input instanceof Request?input.headers:undefined));
      headers.delete('X-SIC-CSRF');const method=String(options.method||(input instanceof Request?input.method:'GET')).toUpperCase();
      if(!['GET','HEAD','OPTIONS'].includes(method)&&!headers.has('X-OLV-Request-ID'))headers.set('X-OLV-Request-ID',crypto.randomUUID());
      const invoke=async force=>{headers.set('Authorization','Bearer '+await token(force));return nativeFetch(target.href,{...options,method,headers,credentials:'omit',cache:'no-store'});};
      let response=await invoke(false);if(response.status===401)response=await invoke(true);return response;
    }catch(error){return new Response(JSON.stringify({logado:false,erro:error.message}),{status:401,headers:{'Content-Type':'application/json'}});}
  };
  document.addEventListener('click',async event=>{
    const link=event.target.closest('a[href]');if(!link)return;
    const url=new URL(link.href,location.href);if(url.origin!==location.origin||!url.pathname.startsWith('/api/'))return;
    event.preventDefault();
    if(window.olvFileDelivery){try{await window.olvFileDelivery.download(url.href,link.download||undefined);}catch(error){alert(error.message);}return;}
    let status=document.getElementById('portalDownloadStatus');if(!status){status=document.createElement('p');status.id='portalDownloadStatus';status.setAttribute('role','status');status.style.cssText='position:fixed;right:20px;bottom:16px;z-index:10000;max-width:80vw;background:#fff;color:#15314b;border:1px solid #cdd7e0;border-radius:8px;padding:12px;box-shadow:0 3px 12px #0002';document.body.appendChild(status);}status.textContent='Preparando download…';
    try{
      const response=await window.fetch(url.href);if(!response.ok){const data=await response.json();throw Error(data.erro||'Arquivo indisponível.');}
      const object=URL.createObjectURL(await response.blob()),download=document.createElement('a');
      const extension=response.headers.get('Content-Type')?.includes('pdf')?'pdf':response.headers.get('Content-Type')?.includes('xml')?'xml':null;
      download.href=object;download.download=response.headers.get('Content-Disposition')?.match(/filename="([^"]+)"/)?.[1]||(extension?'OLV_RHCS.'+extension:'OLV_RHCS_arquivo');
      document.body.appendChild(download);download.click();download.remove();status.textContent='Download preparado: '+download.download;setTimeout(()=>URL.revokeObjectURL(object),60000);setTimeout(()=>status.remove(),15000);
    }catch(error){status.textContent=error.message;alert(error.message);}
  },true);
})();

