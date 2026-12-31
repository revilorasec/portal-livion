// O leitor só devolve o texto. A resolução da peça e as permissões pertencem à API.
const multiple = 'Enquadre apenas um QR code de cada vez.';

function createReader(camera = false) {
  let detector;
  if (globalThis.BarcodeDetector) {
    try {
      detector = new BarcodeDetector({ formats: ['qr_code'] });
    } catch { /* Alguns aparelhos oferecem o detector, mas sem QR. */ }
  }
  let canvas;
  let misses = 0;
  return async image => {
    if (detector) {
      let codes;
      try {
        codes = await detector.detect(image);
      } catch {
        detector = null;
      }
      if (codes?.length > 1) throw new Error(multiple);
      if (codes?.[0]?.rawValue) return codes[0].rawValue;
      // Enquanto o detector nativo funciona, testar o alternativo com menos frequência.
      if (detector && camera && ++misses % 6) return;
    }

    const { default: jsQR } = await import('./vendor/jsQR.mjs');
    const w = image.videoWidth || image.naturalWidth;
    const h = image.videoHeight || image.naturalHeight;
    if (!w || !h) return;
    const ratio = Math.min(1, (camera ? 960 : 1920) / Math.max(w, h));
    const width = Math.max(1, Math.round(w * ratio));
    const height = Math.max(1, Math.round(h * ratio));
    canvas ??= document.createElement('canvas');
    if (canvas.width !== width || canvas.height !== height) {
      canvas.width = width;
      canvas.height = height;
    }
    const context = canvas.getContext('2d', { willReadFrequently: true });
    context.drawImage(image, 0, 0, width, height);
    const decode = () => jsQR(context.getImageData(0, 0, width, height).data, width, height);
    const match = decode();
    if (!match) return;
    // jsQR retorna só o primeiro código. Cubra-o na cópia em memória e procure outro.
    const { topLeftCorner, topRightCorner, bottomRightCorner, bottomLeftCorner } = match.location;
    context.fillStyle = 'white';
    context.beginPath();
    context.moveTo(topLeftCorner.x, topLeftCorner.y);
    for (const point of [topRightCorner, bottomRightCorner, bottomLeftCorner]) context.lineTo(point.x, point.y);
    context.fill();
    if (decode()) throw new Error(multiple);
    return match.data;
  };
}

/** Interromper com AbortController ao fechar a tela ou iniciar outro leitor. */
export async function startScanner(video, onRead, onError, signal) {
  if (signal.aborted) return;
  if (globalThis.isSecureContext === false) {
    throw new Error('A câmera exige HTTPS ou localhost. Você também pode escolher uma imagem.');
  }
  if (!navigator.mediaDevices?.getUserMedia) {
    throw new Error('Câmera indisponível neste navegador. Escolha uma imagem ou digite o código.');
  }
  let stream;
  try {
    stream = await navigator.mediaDevices.getUserMedia({
      audio: false,
      video: { facingMode: { ideal: 'environment' }, width: { ideal: 1280 }, height: { ideal: 720 } }
    });
  } catch (error) {
    if (signal.aborted) return;
    if (error.name === 'NotAllowedError') throw new Error('Permita o acesso à câmera ou escolha uma imagem.');
    throw new Error('Não foi possível usar a câmera. Verifique se ela está disponível e tente de novo.');
  }
  let stopped = false;
  let timer;
  function stop() {
    if (stopped) return;
    stopped = true;
    clearTimeout(timer);
    signal.removeEventListener('abort', stop);
    for (const track of stream.getTracks()) {
      track.removeEventListener('ended', ended);
      track.stop();
    }
    if (video.srcObject === stream) video.srcObject = null;
  }
  function ended() {
    if (stopped) return;
    stop();
    onError(new Error('A câmera foi interrompida. Inicie a leitura novamente.'));
  }
  // A permissão pode chegar depois que o usuário fechou o diálogo.
  if (signal.aborted) return stop();
  signal.addEventListener('abort', stop, { once: true });
  for (const track of stream.getTracks()) track.addEventListener('ended', ended);
  try {
    video.muted = true;
    video.playsInline = true;
    video.srcObject = stream;
    await video.play();
  } catch {
    if (stopped) return;
    stop();
    throw new Error('Não foi possível exibir a câmera. Tente novamente ou escolha uma imagem.');
  }
  const read = createReader(true);
  async function nextFrame() {
    if (stopped) return;
    let result;
    try {
      if (video.readyState >= 2 && video.videoWidth) result = await read(video);
    } catch (error) {
      if (stopped) return;
      stop();
      onError(error);
      return;
    }
    if (stopped) return;
    if (result) {
      stop();
      onRead(result);
    } else {
      timer = setTimeout(nextFrame, 160);
    }
  }
  void nextFrame();
}

/** A imagem nunca é enviada ao servidor nem adicionada às evidências do reparo. */
export async function scanFile(file) {
  if (!['image/png', 'image/jpeg', 'image/webp'].includes(file?.type) || !file.size || file.size > 12 * 1024 ** 2) {
    throw new Error('Escolha uma imagem PNG, JPEG ou WebP de até 12 MB.');
  }
  const url = URL.createObjectURL(file);
  try {
    const image = new Image();
    image.src = url;
    try {
      await image.decode();
    } catch {
      throw new Error('Não foi possível abrir a imagem. Escolha outro arquivo.');
    }
    const result = await createReader()(image);
    if (!result) throw new Error('QR code não encontrado. Tente uma foto mais nítida, com o código inteiro.');
    return result;
  } finally {
    URL.revokeObjectURL(url);
  }
}
