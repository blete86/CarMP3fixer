/**
 * CarAudio Fixer - Analizador binario de compatibilidad MP3 para estéreos de auto (v1.0.0)
 * Detecta:
 * - Falsos MP3 (contenedores RIFF/WAV, ftyp/M4A/MP4, OggS/Opus, fLaC)
 * - Etiquetas ID3v2.4 o portadas gigantes (> 200 KB) que bloquean estéreos antiguos
 * - Frecuencia de muestreo distinta a 44100 Hz (ej. 48000 Hz o 32000 Hz)
 * - Bitrate Variable (cabeceras Xing / VBRI) en lugar de CBR
 * - Caracteres conflictivos en el nombre del fichero (acentos, emojis, símbolos)
 */

const SAMPLE_RATES = {
  MPEG1: [44100, 48000, 32000],
  MPEG2: [22050, 24000, 16000],
  MPEG25: [11025, 12000, 8000]
};

const BITRATES_MPEG1_L3 = [
  0, 32, 40, 48, 56, 64, 80, 96, 112, 128, 160, 192, 224, 256, 320, 0
];

const BITRATES_MPEG2_L3 = [
  0, 8, 16, 24, 32, 40, 48, 56, 64, 80, 96, 112, 128, 144, 160, 0
];

export function sanitizeCarFilename(originalName, index = null) {
  const dotIdx = originalName.lastIndexOf('.');
  const rawBase = dotIdx > 0 ? originalName.slice(0, dotIdx) : originalName;

  // Normalizar tildes/diacríticos y eliminar emojis o símbolos fuera de ASCII seguro
  let clean = rawBase
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/ñ/g, 'n')
    .replace(/Ñ/g, 'N')
    .replace(/[^a-zA-Z0-9 _-]/g, '')
    .replace(/\s+/g, ' ')
    .trim();

  if (!clean) {
    clean = index !== null ? `Track_${String(index + 1).padStart(2, '0')}` : 'Track_CarAudio';
  }

  // Muchos estéreos FAT32 truncan o fallan con nombres > 64 caracteres
  if (clean.length > 60) {
    clean = clean.slice(0, 60).trim();
  }

  return `${clean}.mp3`;
}

export function extractBasicTitleArtist(filename) {
  const base = filename.replace(/\.[^/.]+$/, '');
  const parts = base.split(' - ');
  if (parts.length >= 2) {
    return {
      artist: parts[0].trim().slice(0, 30),
      title: parts.slice(1).join(' - ').trim().slice(0, 30)
    };
  }
  return {
    artist: 'CarAudio',
    title: base.trim().slice(0, 30) || 'Audio Track'
  };
}

export async function analyzeAudioFile(file) {
  const sliceSize = Math.min(file.size, 512 * 1024); // Leemos primeros 512 KB para cabeceras
  const buffer = await file.slice(0, sliceSize).arrayBuffer();
  const bytes = new Uint8Array(buffer);

  const report = {
    originalName: file.name,
    sanitizedName: sanitizeCarFilename(file.name),
    sizeBytes: file.size,
    detectedContainer: 'Desconocido',
    isTrueMp3: false,
    id3Version: 'Ninguna',
    id3SizeBytes: 0,
    sampleRate: null,
    bitrateKbps: null,
    isVbr: false,
    channelMode: null,
    issues: [],
    needsFix: false
  };

  // 1. Comprobar nombre de archivo
  const hasNonAsciiOrWeird = /[^a-zA-Z0-9 ._-]/.test(file.name.replace(/\.[^/.]+$/, ''));
  if (hasNonAsciiOrWeird || !file.name.toLowerCase().endsWith('.mp3') || file.name.length > 64) {
    report.issues.push('Nombre de archivo con tildes, símbolos especiales, longitud excesiva o extensión no .mp3.');
  }

  if (bytes.length < 16) {
    report.issues.push('Archivo demasiado pequeño o corrupto.');
    report.needsFix = true;
    return report;
  }

  // 2. Detectar contenedores "Falso MP3"
  const magic4 = String.fromCharCode(bytes[0], bytes[1], bytes[2], bytes[3]);
  const magic4_offset4 = bytes.length > 8 ? String.fromCharCode(bytes[4], bytes[5], bytes[6], bytes[7]) : '';

  if (magic4 === 'RIFF') {
    report.detectedContainer = 'WAV / RIFF';
    report.issues.push('Falso MP3 o formato WAV sin comprimir: muchos estéreos USB rechazan cabeceras RIFF.');
  } else if (magic4_offset4 === 'ftyp') {
    report.detectedContainer = 'AAC / M4A / MP4';
    report.issues.push('Contenedor MP4/M4A (AAC) detectado: los estéreos clásicos solo decodifican MPEG-1 Layer III.');
  } else if (magic4 === 'OggS') {
    report.detectedContainer = 'OGG / Opus';
    report.issues.push('Contenedor Ogg/Opus detectado (muy común en descargas web renombradas a .mp3).');
  } else if (magic4 === 'fLaC') {
    report.detectedContainer = 'FLAC';
    report.issues.push('Audio FLAC detectado: incompatible con lectores MP3 estándar de automóvil.');
  }

  // 3. Inspeccionar cabecera ID3v2 si existe
  let audioOffset = 0;
  if (bytes[0] === 0x49 && bytes[1] === 0x44 && bytes[2] === 0x33) { // "ID3"
    const verMajor = bytes[3];
    const verRev = bytes[4];
    report.id3Version = `ID3v2.${verMajor}.${verRev}`;

    // Tamaño synchsafe integer (4 bytes * 7 bits)
    const tagSize =
      ((bytes[6] & 0x7f) << 21) |
      ((bytes[7] & 0x7f) << 14) |
      ((bytes[8] & 0x7f) << 7) |
      (bytes[9] & 0x7f);

    report.id3SizeBytes = tagSize + 10;
    audioOffset = report.id3SizeBytes;

    if (verMajor >= 4) {
      report.issues.push(`Etiqueta ${report.id3Version} detectada: los estéreos de auto suelen fallar si no es ID3v2.3.`);
    }
    if (report.id3SizeBytes > 150 * 1024) {
      const kb = Math.round(report.id3SizeBytes / 1024);
      report.issues.push(`Metadatos/portada incrustada muy pesada (${kb} KB): puede congelar la pantalla del coche.`);
    }
  }

  // 4. Buscar frame MPEG Layer III si el offset cae dentro del slice
  if (report.detectedContainer === 'Desconocido') {
    // Si la etiqueta ID3 era gigante y superó nuestro primer slice, leemos desde audioOffset
    let frameBytes = bytes;
    let searchStart = audioOffset;

    if (audioOffset >= bytes.length - 64 && audioOffset < file.size - 64) {
      const extraSlice = await file.slice(audioOffset, Math.min(file.size, audioOffset + 16384)).arrayBuffer();
      frameBytes = new Uint8Array(extraSlice);
      searchStart = 0;
    }

    const frameInfo = findFirstMp3Frame(frameBytes, searchStart);
    if (frameInfo) {
      report.isTrueMp3 = true;
      report.detectedContainer = `MP3 (${frameInfo.mpegVersion} Layer III)`;
      report.sampleRate = frameInfo.sampleRate;
      report.bitrateKbps = frameInfo.bitrateKbps;
      report.isVbr = frameInfo.isVbr;
      report.channelMode = frameInfo.channelMode;

      if (frameInfo.sampleRate !== 44100) {
        report.issues.push(`Frecuencia de muestreo de ${frameInfo.sampleRate} Hz (el estándar seguro para autos es 44100 Hz).`);
      }
      if (frameInfo.isVbr) {
        report.issues.push('Bitrate Variable (VBR) detectado: provoca saltos, duración errónea o rechazo en radios de coche.');
      }
      if (frameInfo.mpegVersion !== 'MPEG-1') {
        report.issues.push(`Versión ${frameInfo.mpegVersion} de baja frecuencia: menor compatibilidad que MPEG-1 Layer III.`);
      }
    } else {
      report.issues.push('No se encontró trama MPEG-1 Layer III válida (posible archivo corrupto o códec distinto).');
    }
  }

  report.needsFix = report.issues.length > 0 || !report.isTrueMp3;
  return report;
}

function findFirstMp3Frame(bytes, startOffset) {
  const limit = Math.min(bytes.length - 48, startOffset + 16384);
  for (let i = Math.max(0, startOffset); i < limit; i++) {
    if (bytes[i] === 0xff && (bytes[i + 1] & 0xe0) === 0xe0) {
      const b1 = bytes[i + 1];
      const b2 = bytes[i + 2];
      const b3 = bytes[i + 3];

      const versionBits = (b1 >> 3) & 0x03;
      const layerBits = (b1 >> 1) & 0x03;
      const bitrateIdx = (b2 >> 4) & 0x0f;
      const sampleIdx = (b2 >> 2) & 0x03;
      const channelIdx = (b3 >> 6) & 0x03;

      // Validar que no sean índices reservados y que sea Layer III (layerBits === 1)
      if (versionBits === 1 || layerBits !== 1 || bitrateIdx === 0 || bitrateIdx === 15 || sampleIdx === 3) {
        continue;
      }

      let mpegVersion = 'MPEG-1';
      let sampleRate = SAMPLE_RATES.MPEG1[sampleIdx];
      let bitrateKbps = BITRATES_MPEG1_L3[bitrateIdx];

      if (versionBits === 2) {
        mpegVersion = 'MPEG-2';
        sampleRate = SAMPLE_RATES.MPEG2[sampleIdx];
        bitrateKbps = BITRATES_MPEG2_L3[bitrateIdx];
      } else if (versionBits === 0) {
        mpegVersion = 'MPEG-2.5';
        sampleRate = SAMPLE_RATES.MPEG25[sampleIdx];
        bitrateKbps = BITRATES_MPEG2_L3[bitrateIdx];
      }

      const channels = ['Estéreo', 'Joint Stereo', 'Dual Channel', 'Mono'][channelIdx];

      // Detectar marca VBR ("Xing", "Info" o "VBRI") dentro de los primeros 48 bytes del frame
      const windowStr = String.fromCharCode(...bytes.slice(i + 4, Math.min(bytes.length, i + 48)));
      const isVbr = windowStr.includes('Xing') || windowStr.includes('VBRI');

      return {
        mpegVersion,
        sampleRate,
        bitrateKbps,
        channelMode: channels,
        isVbr
      };
    }
  }
  return null;
}
