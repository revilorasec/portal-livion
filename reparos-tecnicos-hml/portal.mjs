// Só o Portal pai fornece a sessão. A função de homologação valida cada chamada.
const base = 'https://kvfjjtkwxxbvzlicwnrz.supabase.co/functions/v1/reparos-tecnicos-hml-api';
const denied = 'Abra o aplicativo no Portal Livion com a conta autorizada.';
const fail = (message, status) => Object.assign(new Error(message), { status });

export function inPortal() {
  if (window === window.parent) {
    location.replace('/?app=reparos-tecnicos-hml');
    return false;
  }
  try {
    if (parent.location.origin === location.origin && parent === top) return true;
  } catch { /* Frame de outro domínio. */ }
  document.getElementById('init').textContent = denied;
  return false;
}

async function session(force) {
  try {
    if (parent !== window && parent.location.origin === location.origin && parent === top) {
      const value = typeof parent.__PORTAL_GET_TOKEN__ === 'function'
        ? await parent.__PORTAL_GET_TOKEN__(force) : parent.__PORTAL_TOKEN__;
      if (typeof value === 'string' && value.trim()) return value;
    }
  } catch { /* Não encaminhar erros de autenticação do Portal. */ }
  throw fail(denied, 401);
}

async function request(path, payload, signal) {
  if (!/^\/api\/repairs(?:\/[\w-]+(?:\/photos\/[1-6])?)?(?:\?[^#]*)?$/.test(path)) {
    throw fail('Referência inválida.', 400);
  }
  const send = async force => {
    const headers = { Authorization: 'Bearer ' + await session(force) };
    if (payload) headers['Content-Type'] = 'application/json';
    return fetch(base + path, {
      headers, cache: 'no-store', credentials: 'omit', redirect: 'error', referrerPolicy: 'no-referrer',
      signal, ...(payload && { method: 'POST', body: JSON.stringify(payload) })
    });
  };
  let response = await send(false);
  if (response.status === 401 && !payload && typeof parent.__PORTAL_GET_TOKEN__ === 'function') {
    response = await send(true);
  }
  if ([401, 403].includes(response.status)) throw fail(denied, response.status);
  if (!response.ok) {
    const error = await response.json().catch(() => null);
    const message = typeof error?.error === 'string' && response.status < 500
      ? error.error : 'Homologação indisponível. Confira a ficha antes de tentar novamente.';
    throw fail(message, response.status);
  }
  return response;
}

export async function api(path = '', payload) {
  try {
    const res = await request('/api/repairs' + path, payload, AbortSignal.timeout(payload ? 90000 : 25000));
    return await res.json();
  } catch (error) {
    if (error.status) throw error;
    throw new Error(payload ? 'Envio sem confirmação. Confira a versão antes de repetir.'
      : 'Não foi possível consultar a homologação. Tente de novo.');
  }
}

// Uma sessão de imagens por renderização. A referência não é reutilizada entre fichas.
const displayed = new Set();
let controller;
async function confirmedImage(path, bytes, type) {
  if (!bytes.byteLength || bytes.byteLength > 3 * 1024 ** 2) throw Error();
  const ref = new URL(path, location.origin);
  const file = ref.searchParams.get('file');
  const demo = file === 'demonstracao' && ref.pathname === '/api/repairs/RT-1002/photos/1'
    && ref.searchParams.get('serial') === 'CL-48202';
  if (demo ? !['image/svg+xml', 'text/plain'].includes(type) : type !== 'image/jpeg') throw Error();
  const hash = await crypto.subtle.digest('SHA-256', bytes);
  const digest = Array.from(new Uint8Array(hash), b => b.toString(16).padStart(2, '0')).join('');
  if (digest !== (demo ? '8dd2c61fdfa0bf60aca2977744fb4bf60f5a23dcf174bf25c6c2d24bf852294f' : file)) throw Error();
  return new Blob([bytes], {type: demo ? 'image/svg+xml' : 'image/jpeg'});
}
export function clearPhotos() {
  controller?.abort();
  controller = null;
  document.getElementById('large').removeAttribute('src');
  for (const url of displayed) URL.revokeObjectURL(url);
  displayed.clear();
}

export function loadPhotos(revoke) {
  const section = document.getElementById('photos');
  if (section.hidden || controller) return;
  controller = new AbortController();
  const { signal } = controller;
  section.querySelectorAll('button[data-view]:disabled img[data-path]').forEach(async img => {
    const button = img.closest('button');
    const path = img.dataset.path;
    const attached = () => !signal.aborted && section.contains(img) && img.dataset.path === path;
    const task = new AbortController();
    const stop = () => task.abort();
    signal.addEventListener('abort', stop, { once: true });
    const timer = setTimeout(stop, 30000);
    try {
      const response = await request(path, null, task.signal);
      const type = (response.headers.get('content-type') || '').split(';')[0].trim().toLowerCase();
      const blob = await confirmedImage(path, await response.arrayBuffer(), type);
      if (!attached()) return;
      const url = URL.createObjectURL(blob);
      displayed.add(url);
      img.src = url;
      await img.decode();
      if (!attached()) return;
      img.hidden = false;
      button.disabled = false;
      button.lastChild.textContent = button.dataset.view + ' · Ver foto';
    } catch (error) {
      if (!section.contains(img)) return;
      if (!signal.aborted && [401,403].includes(error.status)) return revoke();
      img.removeAttribute('src');
      button.lastChild.textContent = button.dataset.view + ' · Foto indisponível';
    } finally {
      clearTimeout(timer);
      signal.removeEventListener('abort', stop);
    }
  });
}
