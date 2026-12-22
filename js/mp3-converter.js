/**
 * CarAudio Fixer - Motor de conversión 100% Client-Side sin servidores (v1.1.0)
 * Optimizado específicamente para alojamiento estático en GitHub Pages:
 * - Decodifica y remuestrea a 44.100 Hz usando Web Audio API nativa del navegador.
 * - Delega la codificación MP3 CBR a un Web Worker dedicado (`./mp3-worker.js`) para no bloquear la UI,
 *   con respaldo automático en hilo principal si el entorno restringe Workers.
 * - No realiza ninguna petición a servidores backend ni requiere cabeceras COOP/COEP especiales.
 */

import { extractBasicTitleArtist } from './mp3-analyzer.js';

const TARGET_SAMPLE_RATE = 44100;

function encodeLatin1(str) {
  const clean = (str || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^\x20-\x7E]/g, '');
  const bytes = new Uint8Array(clean.length);
  for (let i = 0; i < clean.length; i++) {
    bytes[i] = clean.charCodeAt(i) & 0xff;
  }
  return bytes;
}

function buildTextFrameId3v23(frameId, text) {
  const textBytes = encodeLatin1(text);
  const payloadLen = 1 + textBytes.length;
  const frame = new Uint8Array(10 + payloadLen);
  for (let i = 0; i < 4; i++) {
    frame[i] = frameId.charCodeAt(i);
  }
  frame[4] = (payloadLen >>> 24) & 0xff;
  frame[5] = (payloadLen >>> 16) & 0xff;
  frame[6] = (payloadLen >>> 8) & 0xff;
  frame[7] = payloadLen & 0xff;
  frame[8] = 0x00;
  frame[9] = 0x00;
  frame[10] = 0x00; // ISO-8859-1
  frame.set(textBytes, 11);
  return frame;
}

export function createCleanId3v23Tag({ title, artist, album = 'CarAudio USB' }) {
  const frames = [
    buildTextFrameId3v23('TIT2', title),
    buildTextFrameId3v23('TPE1', artist),
    buildTextFrameId3v23('TALB', album)
  ];

  const framesTotal = frames.reduce((acc, f) => acc + f.length, 0);
  const header = new Uint8Array(10);
  header[0] = 0x49; // 'I'
  header[1] = 0x44; // 'D'
  header[2] = 0x33; // '3'
  header[3] = 0x03; // v2.3
  header[4] = 0x00;
  header[5] = 0x00;
  header[6] = (framesTotal >>> 21) & 0x7f;
  header[7] = (framesTotal >>> 14) & 0x7f;
  header[8] = (framesTotal >>> 7) & 0x7f;
  header[9] = framesTotal & 0x7f;

  const fullTag = new Uint8Array(10 + framesTotal);
  fullTag.set(header, 0);
  let offset = 10;
  for (const frame of frames) {
    fullTag.set(frame, offset);
    offset += frame.length;
  }
  return fullTag;
}

function floatTo16BitPCM(float32Array) {
  const int16 = new Int16Array(float32Array.length);
  for (let i = 0; i < float32Array.length; i++) {
    const s = Math.max(-1, Math.min(1, float32Array[i]));
    int16[i] = s < 0 ? s * 0x8000 : s * 0x7fff;
  }
  return int16;
}

function encodeViaWorker({ channels, bitrateKbps, leftPCM, rightPCM, id3Tag, onProgress }) {
  return new Promise((resolve, reject) => {
    const workerUrl = new URL('./mp3-worker.js', import.meta.url);
    const worker = new Worker(workerUrl);
    const jobId = Date.now();

    worker.onmessage = (e) => {
      const msg = e.data;
      if (msg.jobId !== jobId) return;

      if (msg.type === 'progress') {
        onProgress?.(msg.pct, `Codificando MP3 CBR ${bitrateKbps} kbps en navegador...`);
      } else if (msg.type === 'done') {
        worker.terminate();
        resolve(new Blob([msg.buffer], { type: 'audio/mpeg' }));
      } else if (msg.type === 'error') {
        worker.terminate();
        reject(new Error(msg.message));
      }
    };

    worker.onerror = (err) => {
      worker.terminate();
      reject(err);
    };

    const transferList = [leftPCM.buffer];
    if (rightPCM) transferList.push(rightPCM.buffer);

    worker.postMessage(
      {
        jobId,
        channels,
        sampleRate: TARGET_SAMPLE_RATE,
        bitrateKbps,
        leftPCM,
        rightPCM,
        id3Tag: id3Tag ? id3Tag.buffer : null
      },
      transferList
    );
  });
}

async function encodeFallbackMainThread({ channels, bitrateKbps, leftPCM, rightPCM, id3Tag, onProgress }) {
  if (typeof window.lamejs === 'undefined') {
    throw new Error('El codificador local MP3 (lamejs) aún no se ha cargado en caché. Revisa tu conexión inicial.');
  }
  const mp3Encoder = new window.lamejs.Mp3Encoder(channels, TARGET_SAMPLE_RATE, bitrateKbps);
  const mp3Chunks = [];
  if (id3Tag) mp3Chunks.push(id3Tag);

  const sampleBlockSize = 1152 * 16;
  const totalSamples = leftPCM.length;

  for (let i = 0; i < totalSamples; i += sampleBlockSize) {
    const leftChunk = leftPCM.subarray(i, i + sampleBlockSize);
    const mp3buf =
      channels === 2 && rightPCM
        ? mp3Encoder.encodeBuffer(leftChunk, rightPCM.subarray(i, i + sampleBlockSize))
        : mp3Encoder.encodeBuffer(leftChunk);

    if (mp3buf.length > 0) mp3Chunks.push(new Uint8Array(mp3buf));
    const pct = 30 + Math.round((i / totalSamples) * 65);
    onProgress?.(pct, `Codificando MP3 CBR ${bitrateKbps} kbps...`);
    await new Promise((r) => setTimeout(r, 0));
  }

  const flushBuf = mp3Encoder.flush();
  if (flushBuf.length > 0) mp3Chunks.push(new Uint8Array(flushBuf));
  return new Blob(mp3Chunks, { type: 'audio/mpeg' });
}

export async function convertAudioToCarMp3(file, options, onProgress) {
  const bitrateKbps = Number(options.bitrateKbps) || 192;
  const forceMono = options.channels === 'mono';
  const writeId3v23 = options.writeId3v23 !== false;

  onProgress?.(5, 'Leyendo archivo en memoria local...');
  const arrayBuffer = await file.arrayBuffer();

  onProgress?.(15, 'Decodificando pista en navegador...');
  const AudioCtx = window.AudioContext || window.webkitAudioContext;
  const tempCtx = new AudioCtx();
  let decodedBuffer;
  try {
    decodedBuffer = await tempCtx.decodeAudioData(arrayBuffer.slice(0));
  } finally {
    if (tempCtx.state !== 'closed') {
      await tempCtx.close();
    }
  }

  const outChannels = forceMono ? 1 : Math.min(2, decodedBuffer.numberOfChannels);
  const targetLength = Math.ceil(decodedBuffer.duration * TARGET_SAMPLE_RATE);

  onProgress?.(26, 'Remuestreando a 44.1 kHz...');
  const offlineCtx = new OfflineAudioContext(outChannels, targetLength, TARGET_SAMPLE_RATE);
  const source = offlineCtx.createBufferSource();
  source.buffer = decodedBuffer;
  source.connect(offlineCtx.destination);
  source.start(0);

  const renderedBuffer = await offlineCtx.startRendering();

  const leftPCM = floatTo16BitPCM(renderedBuffer.getChannelData(0));
  const rightPCM = outChannels === 2 ? floatTo16BitPCM(renderedBuffer.getChannelData(1)) : null;

  const customMeta = {
    title: options.customTitle?.trim(),
    artist: options.customArtist?.trim()
  };
  const fallbackMeta = extractBasicTitleArtist(file.name);
  const id3Tag = writeId3v23
    ? createCleanId3v23Tag({
        title: customMeta.title || fallbackMeta.title,
        artist: customMeta.artist || fallbackMeta.artist
      })
    : null;

  let outputBlob;
  if (typeof Worker !== 'undefined') {
    try {
      // Clonamos vistas por si hubiera que hacer fallback
      const leftCopy = new Int16Array(leftPCM);
      const rightCopy = rightPCM ? new Int16Array(rightPCM) : null;
      outputBlob = await encodeViaWorker({
        channels: outChannels,
        bitrateKbps,
        leftPCM: leftCopy,
        rightPCM: rightCopy,
        id3Tag,
        onProgress
      });
    } catch (workerErr) {
      console.warn('Web Worker no disponible, usando respaldo local en hilo principal:', workerErr);
      outputBlob = await encodeFallbackMainThread({
        channels: outChannels,
        bitrateKbps,
        leftPCM,
        rightPCM,
        id3Tag,
        onProgress
      });
    }
  } else {
    outputBlob = await encodeFallbackMainThread({
      channels: outChannels,
      bitrateKbps,
      leftPCM,
      rightPCM,
      id3Tag,
      onProgress
    });
  }

  onProgress?.(100, '¡Compatible con estéreo de auto!');
  return outputBlob;
}
