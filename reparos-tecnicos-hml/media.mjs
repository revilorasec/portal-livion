import { startScanner, scanFile } from './scanner.mjs?v=normal4';
import { binding } from './domain.mjs?v=normal4';

const $ = id => document.getElementById(id);

async function prepare(file) {
  if (!file?.type.startsWith('image/') || file.type.includes('svg') || file.size > 20 * 1024 ** 2) {
    throw new Error('Escolha uma foto de até 20 MB.');
  }
  const source = new Image();
  const url = URL.createObjectURL(file);
  try {
    source.src = url;
    await source.decode();
    const ratio = Math.min(1, 1920 / Math.max(source.naturalWidth, source.naturalHeight));
    const canvas = document.createElement('canvas');
    canvas.width = Math.max(1, Math.round(source.naturalWidth * ratio));
    canvas.height = Math.max(1, Math.round(source.naturalHeight * ratio));
    canvas.getContext('2d').drawImage(source, 0, 0, canvas.width, canvas.height);
    const data = canvas.toDataURL('image/jpeg', 0.86).split(',')[1];
    if (!data || data.length > 4 * 1024 ** 2) throw new Error();
    return data;
  } catch {
    throw new Error('Não foi possível preparar a foto. Tente outra imagem em JPEG ou PNG.');
  } finally { URL.revokeObjectURL(url); }
}

export function setupMedia(onCode, onPhoto) {
  const scanner = $('scanner');
  let controller;
  const stop = () => controller?.abort();
  function scanError(error) {
    $('scanMsg').textContent = error.message;
    $('video').hidden = true;
    $('retry').hidden = false;
  }
  function result(text) {
    scanner.close();
    onCode(text);
  }
  async function start() {
    stop();
    const { signal } = controller = new AbortController();
    $('video').hidden = false;
    $('retry').hidden = true;
    $('scanMsg').textContent = 'Enquadre um único QR code na câmera.';
    try {
      await startScanner($('video'), result, scanError, signal);
    } catch (error) { if (!signal.aborted) scanError(error); }
  }
  $('scan').onclick = () => {
    scanner.showModal();
    start();
  };
  scanner.onclose = stop;
  $('retry').onclick = start;
  $('chooseQr').onclick = () => $('qrFile').click();
  $('qrFile').onchange = async event => {
    const [file] = event.target.files;
    event.target.value = '';
    if (!file) return;
    stop();
    const { signal } = controller = new AbortController();
    $('scanMsg').textContent = 'Lendo imagem…';
    try {
      const text = await scanFile(file);
      if (!signal.aborted) result(text);
    } catch (error) { if (!signal.aborted) scanError(error); }
  };
  document.addEventListener('visibilitychange', () => {
    if (document.hidden && scanner.open) {
      stop();
      scanError(new Error('Leitura pausada. Retome a câmera ou escolha uma imagem.'));
    }
  });
  window.addEventListener('pagehide', stop);

  const capture = $('capture');
  let session, prepared;
  function resetPreview() {
    prepared = undefined;
    $('attach').hidden = $('preview').hidden = true;
    $('preview').removeAttribute('src');
    $('photoMsg').textContent = '';
  }
  capture.onclose = () => {
    session = undefined;
    resetPreview();
  };
  $('take').onclick = () => $('cameraFile').click();
  $('browse').onclick = () => $('galleryFile').click();
  $('cameraFile').onchange = $('galleryFile').onchange = async event => {
    const [file] = event.target.files;
    event.target.value = '';
    if (!file || !session) return;
    resetPreview();
    const selected = session = { ...session };
    $('photoMsg').textContent = 'Preparando imagem…';
    try {
      const data = await prepare(file);
      if (selected !== session) return;
      prepared = data;
      $('preview').src = 'data:image/jpeg;base64,' + data;
      $('attach').hidden = $('preview').hidden = false;
      $('photoMsg').textContent = '';
    } catch (error) { if (selected === session) $('photoMsg').textContent = error.message; }
  };
  $('attach').onclick = () => {
    if (!prepared || !session) return;
    const error = onPhoto({ ...session, data: prepared, confirmed: true });
    if (error) $('photoMsg').textContent = error;
    else capture.close();
  };
  $('viewer').onclose = () => $('large').removeAttribute('src');
  return (unit, slot) => {
    resetPreview();
    session = { binding: binding(unit), slot };
    $('captureTitle').textContent = 'Adicionar foto ' + slot;
    capture.querySelector('.target').textContent = `ID ${unit.sourceId} · NF Claro ${unit.invoice} · Serial ${unit.serial} · ${unit.type}`;
    $('attach').textContent = 'Confirmar foto · ID ' + unit.sourceId + ' · NF Claro ' + unit.invoice;
    capture.showModal();
  };
}
