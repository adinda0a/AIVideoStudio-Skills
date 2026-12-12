/**
 * Media probing without external tools.
 *
 * The host has no ffprobe, so this module reads container headers directly.
 * It reports only what the bytes prove; unknown fields stay undefined. A
 * provider that lies about metadata is caught by the asset store comparing the
 * probe result with the provider claim.
 */

export type MediaKind = 'video' | 'image' | 'audio' | 'subtitle' | 'other';

export interface ProbeResult {
  kind: MediaKind;
  mimeType?: string;
  width?: number;
  height?: number;
  durationSeconds?: number;
  fps?: number;
  codec?: string;
}

const EXTENSION_KIND: Record<string, MediaKind> = {
  mp4: 'video',
  m4v: 'video',
  mov: 'video',
  webm: 'video',
  mkv: 'video',
  avi: 'video',
  png: 'image',
  jpg: 'image',
  jpeg: 'image',
  webp: 'image',
  gif: 'image',
  avif: 'image',
  mp3: 'audio',
  wav: 'audio',
  m4a: 'audio',
  aac: 'audio',
  ogg: 'audio',
  flac: 'audio',
  opus: 'audio',
  srt: 'subtitle',
  vtt: 'subtitle',
  ass: 'subtitle',
};

const EXTENSION_MIME: Record<string, string> = {
  mp4: 'video/mp4',
  m4v: 'video/mp4',
  mov: 'video/quicktime',
  webm: 'video/webm',
  mkv: 'video/x-matroska',
  png: 'image/png',
  jpg: 'image/jpeg',
  jpeg: 'image/jpeg',
  webp: 'image/webp',
  gif: 'image/gif',
  mp3: 'audio/mpeg',
  wav: 'audio/wav',
  m4a: 'audio/mp4',
  aac: 'audio/aac',
  ogg: 'audio/ogg',
  flac: 'audio/flac',
  opus: 'audio/opus',
  srt: 'text/plain',
  vtt: 'text/vtt',
};

export function extensionOf(nameOrUrl: string): string {
  const clean = nameOrUrl.split('?')[0]!.split('#')[0]!;
  const match = /\.([a-z0-9]{2,5})$/i.exec(clean);
  return match ? match[1]!.toLowerCase() : '';
}

export function kindFromExtension(name: string): MediaKind {
  return EXTENSION_KIND[extensionOf(name)] ?? 'other';
}

export function mimeFromExtension(name: string): string | undefined {
  return EXTENSION_MIME[extensionOf(name)];
}

export function mimeFromMagic(bytes: Buffer): string | undefined {
  if (bytes.length >= 8 && bytes.subarray(4, 8).toString('ascii') === 'ftyp') {
    const brand = bytes.subarray(8, 12).toString('ascii');
    if (brand.startsWith('qt')) return 'video/quicktime';
    if (brand.startsWith('M4A')) return 'audio/mp4';
    return 'video/mp4';
  }
  if (bytes.length >= 4 && bytes[0] === 0x1a && bytes[1] === 0x45 && bytes[2] === 0xdf && bytes[3] === 0xa3) {
    return 'video/webm';
  }
  if (bytes.length >= 8 && bytes.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))) {
    return 'image/png';
  }
  if (bytes.length >= 3 && bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) return 'image/jpeg';
  if (bytes.length >= 6 && bytes.subarray(0, 3).toString('ascii') === 'GIF') return 'image/gif';
  if (bytes.length >= 12 && bytes.subarray(0, 4).toString('ascii') === 'RIFF') {
    const form = bytes.subarray(8, 12).toString('ascii');
    if (form === 'WAVE') return 'audio/wav';
    if (form === 'WEBP') return 'image/webp';
    if (form === 'AVI ') return 'video/x-msvideo';
  }
  if (bytes.length >= 4 && bytes.subarray(0, 4).toString('ascii') === 'fLaC') return 'audio/flac';
  if (bytes.length >= 4 && bytes.subarray(0, 4).toString('ascii') === 'OggS') return 'audio/ogg';
  if (
    bytes.length >= 3 &&
    ((bytes[0] === 0x49 && bytes[1] === 0x44 && bytes[2] === 0x33) || (bytes[0] === 0xff && (bytes[1]! & 0xe0) === 0xe0))
  ) {
    return 'audio/mpeg';
  }
  return undefined;
}

/** Probe one buffer. Never throws on malformed input; returns kind "other". */
export function probeMedia(bytes: Buffer, name = ''): ProbeResult {
  const magicMime = mimeFromMagic(bytes);
  const mime = magicMime ?? mimeFromExtension(name);
  const kind = magicMime
    ? kindOfMime(magicMime)
    : kindFromExtension(name) || (mime ? kindOfMime(mime) : 'other');
  const base: ProbeResult = { kind, ...(mime ? { mimeType: mime } : {}) };
  try {
    switch (mime) {
      case 'video/mp4':
      case 'audio/mp4':
      case 'video/quicktime':
        return { ...base, ...probeMp4(bytes) };
      case 'video/webm':
        return { ...base, ...probeWebm(bytes) };
      case 'image/png':
        return { ...base, ...probePng(bytes) };
      case 'image/jpeg':
        return { ...base, ...probeJpeg(bytes) };
      case 'image/gif':
        return { ...base, ...probeGif(bytes) };
      case 'audio/wav':
        return { ...base, ...probeWav(bytes) };
      case 'audio/mpeg':
        return { ...base, ...probeMp3(bytes) };
      case 'audio/flac':
        return { ...base, ...probeFlac(bytes) };
      default:
        return base;
    }
  } catch {
    return base;
  }
}

function kindOfMime(mime: string): MediaKind {
  if (mime.startsWith('video/')) return 'video';
  if (mime.startsWith('image/')) return 'image';
  if (mime.startsWith('audio/')) return 'audio';
  if (mime.startsWith('text/')) return 'subtitle';
  return 'other';
}

function boxAt(bytes: Buffer, offset: number): { size: number; type: string; header: number } | undefined {
  if (offset + 8 > bytes.length) return undefined;
  let size = bytes.readUInt32BE(offset);
  const type = bytes.subarray(offset + 4, offset + 8).toString('ascii');
  let header = 8;
  if (size === 1) {
    if (offset + 16 > bytes.length) return undefined;
    size = Number(bytes.readBigUInt64BE(offset + 8));
    header = 16;
  }
  if (size < header) return undefined;
  return { size, type, header };
}

function childBoxes(bytes: Buffer, start: number, end: number): Array<{ type: string; payload: number; end: number }> {
  const result: Array<{ type: string; payload: number; end: number }> = [];
  let offset = start;
  while (offset < end) {
    const box = boxAt(bytes, offset);
    if (!box) break;
    const boxEnd = Math.min(end, offset + box.size);
    result.push({ type: box.type, payload: offset + box.header, end: boxEnd });
    offset += box.size;
  }
  return result;
}

export function probeMp4(bytes: Buffer): Partial<ProbeResult> {
  const result: Partial<ProbeResult> = {};
  const top = childBoxes(bytes, 0, bytes.length);
  const moov = top.find((box) => box.type === 'moov');
  if (!moov) return result;
  for (const box of childBoxes(bytes, moov.payload, moov.end)) {
    if (box.type === 'mvhd') {
      const version = bytes[box.payload]!;
      if (version === 1) {
        const timescale = bytes.readUInt32BE(box.payload + 20);
        const duration = Number(bytes.readBigUInt64BE(box.payload + 24));
        if (timescale > 0) result.durationSeconds = Math.round((duration / timescale) * 1000) / 1000;
      } else {
        const timescale = bytes.readUInt32BE(box.payload + 12);
        const duration = bytes.readUInt32BE(box.payload + 16);
        if (timescale > 0) result.durationSeconds = Math.round((duration / timescale) * 1000) / 1000;
      }
    }
    if (box.type === 'trak') {
      const tkhd = childBoxes(bytes, box.payload, box.end).find((child) => child.type === 'tkhd');
      if (!tkhd) continue;
      const version = bytes[tkhd.payload]!;
      const widthOffset = version === 1 ? 88 : 76;
      if (tkhd.payload + widthOffset + 8 <= tkhd.end) {
        const width = bytes.readUInt32BE(tkhd.payload + widthOffset) / 65536;
        const height = bytes.readUInt32BE(tkhd.payload + widthOffset + 4) / 65536;
        if (width > 0 && height > 0) {
          result.width = Math.round(width);
          result.height = Math.round(height);
        }
      }
    }
  }
  const codec = findCodec(bytes);
  if (codec) result.codec = codec;
  return result;
}

function findCodec(bytes: Buffer): string | undefined {
  const known: Array<[string, string]> = [
    ['avc1', 'h264'],
    ['avc3', 'h264'],
    ['hvc1', 'hevc'],
    ['hev1', 'hevc'],
    ['vp09', 'vp9'],
    ['av01', 'av1'],
    ['mp4a', 'aac'],
    ['Opus', 'opus'],
  ];
  for (const [tag, codec] of known) {
    if (bytes.includes(Buffer.from(tag, 'ascii'))) return codec;
  }
  return undefined;
}

export function probeWebm(bytes: Buffer): Partial<ProbeResult> {
  const result: Partial<ProbeResult> = {};
  const duration = findEbmlFloat(bytes, [0x44, 0x89]);
  if (duration !== undefined) result.durationSeconds = Math.round(duration * 1000) / 1000;
  const width = findEbmlUint(bytes, [0xb0]);
  const height = findEbmlUint(bytes, [0xba]);
  if (width && height) {
    result.width = Math.round(width);
    result.height = Math.round(height);
  }
  const codecIndex = bytes.indexOf(Buffer.from([0x86]));
  if (codecIndex >= 0) {
    const size = readVint(bytes, codecIndex + 1);
    if (size) {
      const value = bytes.subarray(size.next, size.next + size.length).toString('ascii');
      if (/V_MPEG4\/ISO\/AVC/i.test(value)) result.codec = 'h264';
      else if (/V_VP9/i.test(value)) result.codec = 'vp9';
      else if (/V_VP8/i.test(value)) result.codec = 'vp8';
      else if (/A_OPUS/i.test(value)) result.codec = 'opus';
      else if (/A_VORBIS/i.test(value)) result.codec = 'vorbis';
    }
  }
  return result;
}

function readVint(bytes: Buffer, offset: number): { length: number; next: number } | undefined {
  if (offset >= bytes.length) return undefined;
  const first = bytes[offset]!;
  let mask = 0x80;
  let length = 1;
  while (length <= 8 && (first & mask) === 0) {
    mask >>= 1;
    length += 1;
  }
  if (length > 8) return undefined;
  return { length, next: offset + length };
}

function findEbmlUint(bytes: Buffer, id: number[]): number | undefined {
  const idBuffer = Buffer.from(id);
  let index = bytes.indexOf(idBuffer);
  while (index >= 0) {
    const size = readVint(bytes, index + id.length);
    if (size && size.length <= 8) {
      const value = bytes.readUIntBE(size.next, size.length);
      if (Number.isFinite(value)) return value;
    }
    index = bytes.indexOf(idBuffer, index + 1);
  }
  return undefined;
}

function findEbmlFloat(bytes: Buffer, id: number[]): number | undefined {
  const idBuffer = Buffer.from(id);
  let index = bytes.indexOf(idBuffer);
  while (index >= 0) {
    const size = readVint(bytes, index + id.length);
    if (size && (size.length === 4 || size.length === 8)) {
      const value = size.length === 4 ? bytes.readFloatBE(size.next) : bytes.readDoubleBE(size.next);
      if (Number.isFinite(value)) return value;
    }
    index = bytes.indexOf(idBuffer, index + 1);
  }
  return undefined;
}

export function probePng(bytes: Buffer): Partial<ProbeResult> {
  if (bytes.length < 24) return {};
  return { width: bytes.readUInt32BE(16), height: bytes.readUInt32BE(20) };
}

export function probeGif(bytes: Buffer): Partial<ProbeResult> {
  if (bytes.length < 10) return {};
  return { width: bytes.readUInt16LE(6), height: bytes.readUInt16LE(8) };
}

export function probeJpeg(bytes: Buffer): Partial<ProbeResult> {
  let offset = 2;
  while (offset < bytes.length - 9) {
    if (bytes[offset] !== 0xff) {
      offset += 1;
      continue;
    }
    const marker = bytes[offset + 1]!;
    const length = bytes.readUInt16BE(offset + 2);
    const isSof = marker >= 0xc0 && marker <= 0xcf && marker !== 0xc4 && marker !== 0xc8 && marker !== 0xcc;
    if (isSof) {
      return { height: bytes.readUInt16BE(offset + 5), width: bytes.readUInt16BE(offset + 7) };
    }
    if (length < 2) break;
    offset += 2 + length;
  }
  return {};
}

export function probeWav(bytes: Buffer): Partial<ProbeResult> {
  let offset = 12;
  let byteRate = 0;
  let bitsPerSample = 0;
  while (offset + 8 <= bytes.length) {
    const id = bytes.subarray(offset, offset + 4).toString('ascii');
    const size = bytes.readUInt32LE(offset + 4);
    if (id === 'fmt ' && offset + 16 <= bytes.length) {
      byteRate = bytes.readUInt32LE(offset + 16);
      bitsPerSample = bytes.readUInt16LE(offset + 22);
    }
    if (id === 'data' && byteRate > 0) {
      return {
        durationSeconds: Math.round((size / byteRate) * 1000) / 1000,
        ...(bitsPerSample > 0 ? { codec: `pcm_s${bitsPerSample}` } : {}),
      };
    }
    offset += 8 + size + (size % 2);
  }
  return {};
}

export function probeFlac(bytes: Buffer): Partial<ProbeResult> {
  const index = bytes.indexOf(Buffer.from('STREAMINFO', 'ascii'));
  if (index < 0 || index + 30 > bytes.length) return {};
  const sampleRate = (bytes.readUInt32BE(index + 14) >> 12) & 0xfffff;
  const totalSamples = ((bytes.readUInt32BE(index + 17) & 0x0f) << 32) | bytes.readUInt32BE(index + 18);
  return sampleRate > 0 ? { durationSeconds: Math.round((totalSamples / sampleRate) * 1000) / 1000 } : {};
}

export function probeMp3(bytes: Buffer): Partial<ProbeResult> {
  let offset = 0;
  if (bytes.length >= 10 && bytes.subarray(0, 3).toString('ascii') === 'ID3') {
    const size =
      ((bytes[6]! & 0x7f) << 21) | ((bytes[7]! & 0x7f) << 14) | ((bytes[8]! & 0x7f) << 7) | (bytes[9]! & 0x7f);
    offset = 10 + size;
  }
  while (offset + 4 <= bytes.length) {
    if (bytes[offset] !== 0xff || (bytes[offset + 1]! & 0xe0) !== 0xe0) {
      offset += 1;
      continue;
    }
    const versionBits = (bytes[offset + 1]! >> 3) & 0x03;
    const layerBits = (bytes[offset + 1]! >> 1) & 0x03;
    const bitrateIndex = (bytes[offset + 2]! >> 4) & 0x0f;
    const sampleRateIndex = (bytes[offset + 2]! >> 2) & 0x03;
    const bitrates = [0, 32, 40, 48, 56, 64, 80, 96, 112, 128, 160, 192, 224, 256, 320, 0];
    const sampleRates = versionBits === 3 ? [44100, 48000, 32000] : versionBits === 2 ? [22050, 24000, 16000] : [11025, 12000, 8000];
    const bitrate = (bitrates[bitrateIndex] ?? 0) * 1000;
    const sampleRate = sampleRates[sampleRateIndex];
    if (bitrate > 0 && sampleRate) {
      return {
        durationSeconds: Math.round(((bytes.length - offset) * 8 * 1000) / bitrate) / 1000,
        codec: layerBits === 1 ? 'mp3' : 'mp2',
      };
    }
    offset += 1;
  }
  return {};
}
