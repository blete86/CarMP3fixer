/**
 * CarAudio Fixer - Web Worker de codificación MP3 CBR en segundo plano (v1.1.0)
 * Ejecuta la compresión MPEG-1 Layer III CBR fuera del hilo principal de interfaz,
 * 100% en el navegador del usuario y compatible con las cabeceras estándar de GitHub Pages
 * (sin requerir SharedArrayBuffer ni cabeceras COOP/COEP de servidor).
 */

const LAME_URLS = [
  'https://cdn.jsdelivr.net/npm/lamejs@1.2.1/lame.min.js',
  'https://unpkg.com/lamejs@1.2.1/lame.min.js'
];

function ensureLameLoaded() {
  if (typeof self.lamejs !== 'undefined') return;
  let lastErr = null;
  for (const url of LAME_URLS) {
    try {
      importScripts(url);
      if (typeof self.lamejs !== 'undefined') return;
    } catch (err) {
      lastErr = err;
    }
  }
  throw new Error('No se pudo inicializar el motor MP3 en el Web Worker: ' + (lastErr?.message || 'Sin conexión inicial'));
}

self.onmessage = (e) => {
  const { jobId, channels, sampleRate, bitrateKbps, leftPCM, rightPCM, id3Tag } = e.data;

  try {
    ensureLameLoaded();

    const encoder = new self.lamejs.Mp3Encoder(channels, sampleRate, bitrateKbps);
    const chunks = [];

    if (id3Tag && id3Tag.byteLength > 0) {
      chunks.push(new Uint8Array(id3Tag));
    }

    const blockSize = 1152 * 24;
    const totalSamples = leftPCM.length;

    for (let i = 0; i < totalSamples; i += blockSize) {
      const leftChunk = leftPCM.subarray(i, i + blockSize);
      let encoded;
      if (channels === 2 && rightPCM) {
        const rightChunk = rightPCM.subarray(i, i + blockSize);
        encoded = encoder.encodeBuffer(leftChunk, rightChunk);
      } else {
        encoded = encoder.encodeBuffer(leftChunk);
      }

      if (encoded.length > 0) {
        chunks.push(new Uint8Array(encoded));
      }

      const pct = 30 + Math.round((i / totalSamples) * 66);
      self.postMessage({ type: 'progress', jobId, pct });
    }

    const tail = encoder.flush();
    if (tail.length > 0) {
      chunks.push(new Uint8Array(tail));
    }

    // Concatenar en un único ArrayBuffer transferible (copia cero de vuelta al hilo principal)
    const totalLength = chunks.reduce((acc, c) => acc + c.byteLength, 0);
    const result = new Uint8Array(totalLength);
    let offset = 0;
    for (const c of chunks) {
      result.set(c, offset);
      offset += c.byteLength;
    }

    self.postMessage(
      { type: 'done', jobId, buffer: result.buffer },
      [result.buffer]
    );
  } catch (err) {
    self.postMessage({
      type: 'error',
      jobId,
      message: err.message || 'Fallo interno durante la codificación MP3 en el navegador.'
    });
  }
};
