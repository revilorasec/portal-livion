import {mount} from './painel.mjs';

const endpoint='https://kvfjjtkwxxbvzlicwnrz.supabase.co/functions/v1/reparos-tecnicos-hml-api/api/amostra';
export function start(section,revoke) {
  const node=document.createElement('div');
  const root=node.attachShadow({mode:'open'});
  const link=document.createElement('link');
  link.rel='stylesheet';
  link.href=new URL('./painel.css',import.meta.url).href;
  root.append(link);
  section.append(node);
  const controller=new AbortController();
  const allowed=()=>!controller.signal.aborted && node.isConnected && parent!==window &&
    parent===top && parent.location.origin===location.origin;
  let panel,items;
  async function call(path='',file) {
    async function send(force) {
      if(!allowed())throw Error();
      const token=typeof parent.__PORTAL_GET_TOKEN__==='function'?
        await parent.__PORTAL_GET_TOKEN__(force):parent.__PORTAL_TOKEN__;
      if(!token||!allowed())throw Error();
      return fetch(endpoint+path,{
        headers:{Authorization:'Bearer '+token,...(file?{'Content-Type':'application/json'}:{})},
        cache:'no-store',credentials:'omit',redirect:'error',referrerPolicy:'no-referrer',
        signal:controller.signal,...(file?{method:'POST',body:file}:{})
      });
    }
    let res=await send(false);
    if(res.status===401&&!file)res=await send(true);
    if([401,403].includes(res.status) && allowed())revoke();
    if(!res.ok||!allowed())throw Error();
    return res;
  }
  async function photo(item,ref){
    if(!items?.includes(item)||!item.photos.includes(ref)||!item.id || !item.invoice ||
      !/^[0-9a-f]{64}$/.test(ref.sha256))throw Error();
    const blob=await (await call('/foto/'+ref.sha256)).blob();
    if(blob.type!=='image/jpeg'||blob.size>4194304)throw Error();
    const hash=await crypto.subtle.digest('SHA-256',await blob.arrayBuffer());
    const actual=Array.from(new Uint8Array(hash),n=>n.toString(16).padStart(2,'0')).join('');
    if(!allowed()||actual!==ref.sha256)throw Error();
    return blob;
  }
  async function load(){
    const data=await (await call()).json();
    if(!allowed())throw Error();
    if(data.empty && data.canImport){
      queueMicrotask(()=>{if(allowed())prepare();});
      throw Error();
    }
    items=data.items;
    return data;
  }
  function prepare(){
    panel?.destroy();
    const box=document.createElement('div');
    box.innerHTML='<p>Aguardando a amostra privada validada para esta conta.</p><label>Pacote verificado <input type="file" accept=".json,application/json"></label> <button type="button" disabled>Carregar amostra verificada</button><p role="status"></p>';
    const file=box.querySelector('input'),submit=box.querySelector('button'),status=box.querySelector('[role=status]');
    file.onchange=()=>{submit.disabled=file.files.length!==1;};
    submit.onclick=async()=>{
      const pack=file.files[0];
      if(!pack||pack.size>25000000)return;
      file.disabled=submit.disabled=true;
      status.textContent='Conferindo os arquivos…';
      try{
        const result=await (await call('/importar',pack)).json();
        if(!result.ok || !allowed())throw Error();
        box.remove();
        panel=mount(root,{load,photo});
      }catch{
        status.textContent='Envio não confirmado. Reabra a amostra para conferir.';
      }
    };
    section.prepend(box);
  }
  panel=mount(root,{load,photo});
  const onHide=async()=>{
    if(!allowed()||!items)return;
    if(document.hidden){node.hidden=true;return;}
    try{
      const fresh=await (await call()).json();
      if(!allowed())return;
      if(JSON.stringify(fresh.items)!==JSON.stringify(items))throw Error();
      node.hidden=document.hidden;
    }catch{if(allowed())revoke();}
  };
  document.addEventListener('visibilitychange',onHide);
  return {destroy(){
    document.removeEventListener('visibilitychange',onHide);
    controller.abort();items=null;panel?.destroy();node.remove();
  }};
}
