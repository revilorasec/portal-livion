const base = 'https://kvfjjtkwxxbvzlicwnrz.supabase.co/functions/v1/lpu-nokia-api/';
const feedback = {
  UNAUTHENTICATED:'Sua sessão terminou. Abra o aplicativo pelo Portal Livion.',
  FORBIDDEN:'Sua conta não tem permissão para esta operação.',
  CONFLICT:'O registro foi atualizado por outra pessoa. Confira os dados na lista antes de salvar novamente.',
  INVALID:'Confira os campos e o valor do desconto.',
  PHOTO:'Use uma foto JPEG, PNG ou WebP de até 3 MB.',
  DRIVE:'Não foi possível conferir as fotos no OneDrive. Tente novamente em instantes.',
  NOT_FOUND:'Cotação não encontrada. Atualize a lista.'
};
async function token(force) {
  for (const host of [window.parent,window.opener]) {
    try {
      if (host && host !== window && typeof host.__PORTAL_GET_TOKEN__ === 'function') {
        return await host.__PORTAL_GET_TOKEN__(force);
      }
    } catch { /* Another origin. */ }
  }
  if (!window.BroadcastChannel) return '';
  return new Promise(resolve => {
    const c = new BroadcastChannel('livion-portal-session');
    const requestId = crypto.randomUUID();
    const done = value => { clearTimeout(timer); c.close(); resolve(value); };
    const timer = setTimeout(() => done(''),2500);
    c.onmessage = ({data}) => {
      if (data?.type === 'PORTAL_TOKEN_RESPONSE' && data.requestId === requestId) done(data.token);
    };
    c.postMessage({type:'PORTAL_TOKEN_REQUEST',requestId});
  });
}
export async function api(path,body,force=false) {
  const bearer = await token(force);
  if (!bearer) throw new Error(feedback.UNAUTHENTICATED);
  const headers = {authorization:'Bearer ' + bearer};
  const json = body && !(body instanceof FormData);
  if (json) headers['Content-Type']='application/json';
  let response;
  try {
    response = await fetch(base + path,{headers,cache:'no-store',method:body?'POST':'GET',
      body:json ? JSON.stringify(body) : body,signal:AbortSignal.timeout(path==='save'?90000:30000)});
  } catch { throw new Error('Sem resposta do Portal. Confira sua conexão e tente novamente.'); }
  if (response.status === 401 && !force) return api(path,body,true);
  const data = await response.json().catch(()=>null);
  if (!response.ok || !data) throw new Error(feedback[data?.error] || 'O Portal não conseguiu concluir a operação. Tente novamente.');
  return data;
}

// Request only visible photos. Temporary OneDrive URLs stay in memory.
const queue = new Set(), cache = new Map();
let timer;
function schedule(img) {
  if (!img.isConnected) return;
  const cached = cache.get(img.dataset.photo);
  if (cached?.until > Date.now()) { img.src=cached.url; return; }
  queue.add(img);
  clearTimeout(timer);
  timer=setTimeout(load,45);
}
async function load() {
  const waiting = [...queue].filter(i=>i.isConnected);
  queue.clear();
  const ids = [...new Set(waiting.map(i=>Number(i.dataset.photo.split('/')[0])))];
  while (ids.length) {
    const batch=ids.splice(0,20);
    const targets=waiting.filter(img=>batch.includes(Number(img.dataset.photo.split('/')[0])));
    try {
      const refs=await api('photos',{ids:batch});
      for (const ref of refs) if (ref.url) cache.set(ref.id+'/'+ref.view,{url:ref.url,until:Date.now()+145000});
      for (const img of targets) {
        if (!img.isConnected) continue;
        const url=cache.get(img.dataset.photo)?.url;
        if (url) img.src=url;
        else img.alt='Indisponível';
      }
    } catch { for (const img of targets) img.alt='Toque para tentar'; }
  }
}
const observer = new IntersectionObserver(entries=>{
  for (const e of entries) if (e.isIntersecting) { observer.unobserve(e.target); schedule(e.target); }
},{rootMargin:'160px'});
export function hydrate() {
  observer.disconnect();
  document.querySelectorAll('img[data-photo]:not([src])').forEach(img=>observer.observe(img));
}
export function resetPhotos() { cache.clear(); queue.clear(); }
export function retry(img) {
  cache.delete(img.dataset.photo);
  img.alt='Carregando…';
  schedule(img);
}

export async function prepareImage(file) {
  if (!file || !file.type.startsWith('image/') || file.size>30000000) throw new Error(feedback.PHOTO);
  let bmp;
  try { bmp = await createImageBitmap(file); } catch { throw new Error('Não foi possível abrir essa imagem. Selecione outra foto.'); }
  const scale = Math.min(1,1800/Math.max(bmp.width,bmp.height));
  const canvas = document.createElement('canvas');
  canvas.width=Math.max(1,Math.round(bmp.width*scale));
  canvas.height=Math.max(1,Math.round(bmp.height*scale));
  canvas.getContext('2d').drawImage(bmp,0,0,canvas.width,canvas.height);
  bmp.close();
  const jpg = await new Promise(resolve=>canvas.toBlob(resolve,'image/jpeg',0.87));
  if (!jpg || jpg.size > 3000000) throw new Error(feedback.PHOTO);
  return jpg;
}
