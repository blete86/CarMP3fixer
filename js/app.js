import { analyzeAudioFile, sanitizeCarFilename } from './mp3-analyzer.js';
import { convertAudioToCarMp3 } from './mp3-converter.js';
import { buildClientZip } from './zip-builder.js';

const state = {
  items: [],
  isProcessingBatch: false,
  deferredInstallPrompt: null
};

// DOM References
const dropzone = document.getElementById('dropzone');
const fileInput = document.getElementById('fileInput');
const folderInput = document.getElementById('folderInput');
const btnSelectFiles = document.getElementById('btnSelectFiles');
const btnSelectFolder = document.getElementById('btnSelectFolder');
const btnLoadDemo = document.getElementById('btnLoadDemo');
const btnFixAll = document.getElementById('btnFixAll');
const btnDownloadZip = document.getElementById('btnDownloadZip');
const btnClearQueue = document.getElementById('btnClearQueue');
const btnInstallPwa = document.getElementById('btnInstallPwa');
const fileListEl = document.getElementById('fileList');
const networkBadgeDot = document.getElementById('networkBadgeDot');
const networkBadgeText = document.getElementById('networkBadgeText');

const statTotalEl = document.getElementById('statTotal');
const statIssuesEl = document.getElementById('statIssues');
const statFixedEl = document.getElementById('statFixed');

const optBitrate = document.getElementById('optBitrate');
const optChannels = document.getElementById('optChannels');
const optCleanNames = document.getElementById('optCleanNames');
const optWriteId3 = document.getElementById('optWriteId3');

const AUDIO_EXTENSIONS = ['.mp3', '.wav', '.m4a', '.aac', '.ogg', '.opus', '.flac'];

function updateNetworkStatus() {
  const isOnline = navigator.onLine;
  if (networkBadgeDot && networkBadgeText) {
    networkBadgeDot.className = isOnline ? 'dot-online' : 'dot-offline';
    networkBadgeText.textContent = isOnline
      ? 'Sin Servidor · 100% Navegador'
      : 'Modo Offline Activo · 100% Local';
  }
}

function formatBytes(bytes) {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

function getConversionOptions() {
  return {
    bitrateKbps: Number(optBitrate.value),
    channels: optChannels.value,
    cleanNames: optCleanNames.checked,
    writeId3v23: optWriteId3.checked
  };
}

function computeOutputName(item, idx) {
  if (optCleanNames.checked) {
    return sanitizeCarFilename(item.file.name, idx);
  }
  const base = item.file.name.replace(/\.[^/.]+$/, '');
  return `${base}_car.mp3`;
}

function isSupportedAudioFile(file) {
  if (file.type && file.type.startsWith('audio/')) return true;
  const lower = file.name.toLowerCase();
  return AUDIO_EXTENSIONS.some((ext) => lower.endsWith(ext));
}

async function addFiles(fileList) {
  const files = Array.from(fileList).filter(isSupportedAudioFile);
  if (!files.length) return;

  for (const file of files) {
    const id = crypto.randomUUID ? crypto.randomUUID() : `${Date.now()}_${Math.random()}`;
    const report = await analyzeAudioFile(file);

    state.items.push({
      id,
      file,
      report,
      status: 'analyzed',
      progress: 0,
      statusText: report.needsFix ? 'Requiere reparación para auto' : 'Compatible (puedes re-normalizar si falla)',
      outputBlob: null,
      outputName: sanitizeCarFilename(file.name, state.items.length),
      outputUrl: null
    });
  }

  renderQueue();
}

async function generateProblematicDemoFile() {
  const sampleRate = 48000;
  const durationSec = 2.5;
  const numSamples = Math.floor(sampleRate * durationSec);
  const buffer = new ArrayBuffer(44 + numSamples * 2);
  const view = new DataView(buffer);

  const writeStr = (offset, str) => {
    for (let i = 0; i < str.length; i++) view.setUint8(offset + i, str.charCodeAt(i));
  };

  writeStr(0, 'RIFF');
  view.setUint32(4, 36 + numSamples * 2, true);
  writeStr(8, 'WAVE');
  writeStr(12, 'fmt ');
  view.setUint32(16, 16, true);
  view.setUint16(20, 1, true);
  view.setUint16(22, 1, true);
  view.setUint32(24, sampleRate, true);
  view.setUint32(28, sampleRate * 2, true);
  view.setUint16(32, 2, true);
  view.setUint16(34, 16, true);
  writeStr(36, 'data');
  view.setUint32(40, numSamples * 2, true);

  for (let i = 0; i < numSamples; i++) {
    const t = i / sampleRate;
    const env = Math.min(1, t * 8) * Math.exp(-t * 1.1);
    const wave =
      0.45 * Math.sin(2 * Math.PI * 261.63 * t) +
      0.30 * Math.sin(2 * Math.PI * 329.63 * t) +
      0.25 * Math.sin(2 * Math.PI * 392.00 * t);
    const sample = Math.max(-1, Math.min(1, wave * env));
    view.setInt16(44 + i * 2, sample * 0x7fff, true);
  }

  const demoFile = new File(
    [buffer],
    'Canción Éxito #1 (Falso MP3 48kHz) 🚗🎵.mp3',
    { type: 'audio/mpeg' }
  );
  await addFiles([demoFile]);
}

async function processSingleItem(item, index) {
  if (item.status === 'converting') return;
  item.status = 'converting';
  item.progress = 2;
  item.statusText = 'Iniciando en navegador...';
  renderQueue();

  try {
    const options = getConversionOptions();
    const blob = await convertAudioToCarMp3(item.file, options, (pct, msg) => {
      item.progress = pct;
      item.statusText = msg;
      updateItemProgressDom(item);
    });

    if (item.outputUrl) {
      URL.revokeObjectURL(item.outputUrl);
    }

    item.outputBlob = blob;
    item.outputName = computeOutputName(item, index);
    item.outputUrl = URL.createObjectURL(blob);
    item.status = 'fixed';
    item.progress = 100;
    item.statusText = `Convertido en local a MP3 CBR ${options.bitrateKbps} kbps · 44.1 kHz · ID3v2.3`;
  } catch (err) {
    console.error(err);
    item.status = 'error';
    item.statusText = err.message || 'Error al decodificar o convertir el archivo.';
  }

  renderQueue();
}

async function processAllItems() {
  if (state.isProcessingBatch || !state.items.length) return;
  state.isProcessingBatch = true;
  renderQueue();

  for (let i = 0; i < state.items.length; i++) {
    const item = state.items[i];
    if (item.status !== 'fixed') {
      await processSingleItem(item, i);
    }
  }

  state.isProcessingBatch = false;
  renderQueue();
}

async function downloadAllAsZip() {
  const fixedItems = state.items.filter((it) => it.status === 'fixed' && it.outputBlob);
  if (!fixedItems.length) return;

  btnDownloadZip.disabled = true;
  const originalText = btnDownloadZip.textContent;
  btnDownloadZip.textContent = 'Generando ZIP local...';

  try {
    const usedNames = new Set();
    const entries = fixedItems.map((item, idx) => {
      let finalName = computeOutputName(item, idx);
      if (usedNames.has(finalName.toLowerCase())) {
        const base = finalName.replace(/\.mp3$/i, '');
        finalName = `${base}_${idx + 1}.mp3`;
      }
      usedNames.add(finalName.toLowerCase());
      return { name: finalName, blob: item.outputBlob };
    });

    // Generador ZIP 100% nativo en JS sin servidores ni dependencias externas
    const zipBlob = await buildClientZip(entries);
    const url = URL.createObjectURL(zipBlob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'USB_Auto_MP3_Reparados.zip';
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 5000);
  } finally {
    btnDownloadZip.disabled = false;
    btnDownloadZip.textContent = originalText;
  }
}

function removeItem(id) {
  const idx = state.items.findIndex((i) => i.id === id);
  if (idx !== -1) {
    if (state.items[idx].outputUrl) {
      URL.revokeObjectURL(state.items[idx].outputUrl);
    }
    state.items.splice(idx, 1);
    renderQueue();
  }
}

function clearQueue() {
  if (state.isProcessingBatch) return;
  state.items.forEach((it) => {
    if (it.outputUrl) URL.revokeObjectURL(it.outputUrl);
  });
  state.items = [];
  renderQueue();
}

function updateItemProgressDom(item) {
  const bar = document.getElementById(`prog-bar-${item.id}`);
  const lbl = document.getElementById(`prog-lbl-${item.id}`);
  const pct = document.getElementById(`prog-pct-${item.id}`);
  if (bar) bar.style.width = `${item.progress}%`;
  if (lbl) lbl.textContent = item.statusText;
  if (pct) pct.textContent = `${item.progress}%`;
}

function escapeHtml(str) {
  return String(str)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function renderQueue() {
  const total = state.items.length;
  const withIssues = state.items.filter((i) => i.report.needsFix).length;
  const fixedCount = state.items.filter((i) => i.status === 'fixed').length;

  statTotalEl.textContent = `Archivos: ${total}`;
  statIssuesEl.textContent = `Con problemas: ${withIssues}`;
  statFixedEl.textContent = `Reparados: ${fixedCount}`;

  btnFixAll.disabled = total === 0 || state.isProcessingBatch || fixedCount === total;
  btnDownloadZip.disabled = fixedCount === 0 || state.isProcessingBatch;
  btnClearQueue.disabled = total === 0 || state.isProcessingBatch;

  if (total === 0) {
    fileListEl.innerHTML = `
      <div class="empty-state">
        Aún no has cargado pistas. Arrastra archivos o carpetas aquí arriba o pulsa <strong>"Cargar pista de prueba con fallos"</strong> para comprobar cómo todo se repara en tu navegador sin subir nada a ningún servidor.
      </div>
    `;
    return;
  }

  fileListEl.innerHTML = state.items
    .map((item, idx) => {
      const r = item.report;
      const targetName = computeOutputName(item, idx);
      const cardClass =
        item.status === 'fixed'
          ? 'status-fixed'
          : r.needsFix
          ? 'status-issues'
          : '';

      let statusBadge = '';
      if (item.status === 'fixed') {
        statusBadge = `<span class="badge badge-ok">Listo para USB Auto</span>`;
      } else if (item.status === 'error') {
        statusBadge = `<span class="badge badge-err">Error</span>`;
      } else if (r.needsFix) {
        statusBadge = `<span class="badge badge-warn">${r.issues.length} incompatibilidad(es)</span>`;
      } else {
        statusBadge = `<span class="badge badge-ok">Estándar compatible</span>`;
      }

      const techBadges = [
        `<span class="badge badge-info">${escapeHtml(r.detectedContainer)}</span>`,
        `<span class="badge badge-info">${formatBytes(r.sizeBytes)}</span>`
      ];
      if (r.sampleRate) {
        techBadges.push(`<span class="badge badge-info">${r.sampleRate} Hz</span>`);
      }
      if (r.bitrateKbps) {
        techBadges.push(`<span class="badge badge-info">${r.isVbr ? 'VBR' : 'CBR'} ~${r.bitrateKbps} kbps</span>`);
      }
      if (r.id3Version !== 'Ninguna') {
        techBadges.push(`<span class="badge badge-info">${escapeHtml(r.id3Version)}</span>`);
      }

      const issuesHtml =
        item.status === 'fixed'
          ? `<ul class="issues-list fixed-summary">
               <li>Audio recodificado localmente en Web Worker a MPEG-1 Layer III CBR (${optBitrate.value} kbps, 44100 Hz).</li>
               <li>Etiquetas limpiadas a ID3v2.3 sin portadas pesadas y nombre seguro FAT32: <strong>${escapeHtml(item.outputName)}</strong> (${formatBytes(item.outputBlob.size)}).</li>
             </ul>`
          : r.issues.length > 0
          ? `<ul class="issues-list">
               ${r.issues.map((iss) => `<li>${escapeHtml(iss)}</li>`).join('')}
             </ul>`
          : '';

      const progressHtml =
        item.status === 'converting'
          ? `<div>
               <div class="progress-wrap"><div class="progress-bar" id="prog-bar-${item.id}" style="width:${item.progress}%"></div></div>
               <div class="progress-label"><span id="prog-lbl-${item.id}">${escapeHtml(item.statusText)}</span><span id="prog-pct-${item.id}">${item.progress}%</span></div>
             </div>`
          : item.status === 'error'
          ? `<div style="color:#fb7185;font-size:0.83rem;">${escapeHtml(item.statusText)}</div>`
          : '';

      const actionButtons =
        item.status === 'fixed'
          ? `<audio class="mini-player" controls src="${item.outputUrl}"></audio>
             <a class="btn btn-success btn-sm" href="${item.outputUrl}" download="${escapeHtml(item.outputName)}">Descargar MP3</a>`
          : `<button class="btn btn-primary btn-sm" data-action="fix" data-id="${item.id}" ${
              item.status === 'converting' || state.isProcessingBatch ? 'disabled' : ''
            }>Reparar pista</button>`;

      return `
        <div class="file-item ${cardClass}">
          <div class="file-item-top">
            <div class="file-info">
              <h4>${escapeHtml(r.originalName)}</h4>
              <div class="file-sanitized">→ Salida USB: ${escapeHtml(targetName)}</div>
              <div class="file-meta-row">
                ${statusBadge}
                ${techBadges.join('')}
              </div>
            </div>
            <div class="item-actions">
              ${actionButtons}
              <button class="btn btn-ghost btn-sm" data-action="remove" data-id="${item.id}" ${
                item.status === 'converting' || state.isProcessingBatch ? 'disabled' : ''
              } title="Quitar de la lista">✕</button>
            </div>
          </div>
          ${issuesHtml}
          ${progressHtml}
        </div>
      `;
    })
    .join('');
}

// Event Listeners
btnSelectFiles.addEventListener('click', (e) => {
  e.stopPropagation();
  fileInput.click();
});

btnSelectFolder.addEventListener('click', (e) => {
  e.stopPropagation();
  folderInput.click();
});

dropzone.addEventListener('click', () => fileInput.click());

fileInput.addEventListener('change', async (e) => {
  await addFiles(e.target.files);
  fileInput.value = '';
});

folderInput.addEventListener('change', async (e) => {
  await addFiles(e.target.files);
  folderInput.value = '';
});

dropzone.addEventListener('dragover', (e) => {
  e.preventDefault();
  dropzone.classList.add('dragover');
});

dropzone.addEventListener('dragleave', () => {
  dropzone.classList.remove('dragover');
});

dropzone.addEventListener('drop', async (e) => {
  e.preventDefault();
  dropzone.classList.remove('dragover');
  if (e.dataTransfer?.files?.length) {
    await addFiles(e.dataTransfer.files);
  }
});

btnLoadDemo.addEventListener('click', async (e) => {
  e.stopPropagation();
  await generateProblematicDemoFile();
});

btnFixAll.addEventListener('click', processAllItems);
btnDownloadZip.addEventListener('click', downloadAllAsZip);
btnClearQueue.addEventListener('click', clearQueue);

optCleanNames.addEventListener('change', renderQueue);

fileListEl.addEventListener('click', async (e) => {
  const btn = e.target.closest('button[data-action]');
  if (!btn) return;
  const action = btn.dataset.action;
  const id = btn.dataset.id;
  const idx = state.items.findIndex((i) => i.id === id);
  if (idx === -1) return;

  if (action === 'fix') {
    await processSingleItem(state.items[idx], idx);
  } else if (action === 'remove') {
    removeItem(id);
  }
});

window.addEventListener('online', updateNetworkStatus);
window.addEventListener('offline', updateNetworkStatus);
updateNetworkStatus();

// PWA Service Worker & Install Prompt
if ('serviceWorker' in navigator) {
  window.addEventListener('load', () => {
    navigator.serviceWorker.register('./sw.js', { scope: './' }).catch((err) => {
      console.warn('Registro de Service Worker omitido en entorno sin HTTPS:', err);
    });
  });
}

window.addEventListener('beforeinstallprompt', (e) => {
  e.preventDefault();
  state.deferredInstallPrompt = e;
  btnInstallPwa.classList.remove('hidden');
});

btnInstallPwa.addEventListener('click', async () => {
  if (!state.deferredInstallPrompt) return;
  state.deferredInstallPrompt.prompt();
  await state.deferredInstallPrompt.userChoice;
  state.deferredInstallPrompt = null;
  btnInstallPwa.classList.add('hidden');
});

renderQueue();
