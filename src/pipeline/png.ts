import { inflateSync, deflateSync } from 'zlib';
import jpeg from 'jpeg-js';
import type { ImageData } from '../types/common.js';

const PNG_SIG = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);
const JPEG_SIG = Buffer.from([0xff, 0xd8, 0xff]);
const WEBP_SIG = Buffer.from('RIFF', 'ascii');

export type ImageFormat = 'png' | 'jpeg' | 'webp' | 'unknown';

export function detectFormat(buf: Buffer): ImageFormat {
  if (buf.length >= 8 && buf.subarray(0, 8).equals(PNG_SIG)) return 'png';
  if (buf.length >= 3 && buf.subarray(0, 3).equals(JPEG_SIG)) return 'jpeg';
  if (
    buf.length >= 12 &&
    buf.subarray(0, 4).equals(WEBP_SIG) &&
    buf.toString('ascii', 8, 12) === 'WEBP'
  ) {
    return 'webp';
  }
  return 'unknown';
}

function paeth(a: number, b: number, c: number): number {
  const p = a + b - c;
  const pa = Math.abs(p - a);
  const pb = Math.abs(p - b);
  const pc = Math.abs(p - c);
  if (pa <= pb && pa <= pc) return a;
  if (pb <= pc) return b;
  return c;
}

const PNG_CHANNELS: Record<number, number> = { 0: 1, 2: 3, 3: 1, 4: 2, 6: 4 };

export function decodePNG(buf: Buffer): ImageData {
  if (!buf.subarray(0, 8).equals(PNG_SIG)) throw new Error('Not a PNG file');

  let pos = 8;
  let width = 0;
  let height = 0;
  let bitDepth = 0;
  let colorType = 0;
  let interlace = 0;
  let palette: Buffer | undefined;
  let trns: Buffer | undefined;
  const idatChunks: Buffer[] = [];

  while (pos + 8 <= buf.length) {
    const len = buf.readUInt32BE(pos);
    const type = buf.toString('ascii', pos + 4, pos + 8);
    const data = buf.subarray(pos + 8, pos + 8 + len);

    if (type === 'IHDR') {
      width = data.readUInt32BE(0);
      height = data.readUInt32BE(4);
      bitDepth = data[8]!;
      colorType = data[9]!;
      interlace = data[12]!;
    } else if (type === 'PLTE') {
      palette = data;
    } else if (type === 'tRNS') {
      trns = data;
    } else if (type === 'IDAT') {
      idatChunks.push(data);
    } else if (type === 'IEND') {
      break;
    }

    pos += 12 + len;
  }

  const srcChannels = PNG_CHANNELS[colorType];
  if (!srcChannels) throw new Error(`Unsupported PNG color type: ${colorType}`);
  if (interlace !== 0) {
    throw new Error(
      'Interlaced (Adam7) PNG is not supported. Re-save the image without interlacing.'
    );
  }
  const subByte = bitDepth === 1 || bitDepth === 2 || bitDepth === 4;
  const depthOk =
    bitDepth === 8 ||
    (bitDepth === 16 && colorType !== 3) ||
    (subByte && (colorType === 0 || colorType === 3));
  if (!depthOk) {
    throw new Error(`Unsupported PNG bit depth ${bitDepth} for color type ${colorType}`);
  }
  if (colorType === 3 && !palette) throw new Error('Palette PNG without a PLTE chunk');

  const raw = inflateSync(Buffer.concat(idatChunks));
  const srcStride = Math.ceil((width * srcChannels * bitDepth) / 8);
  const bpp = Math.max(1, (srcChannels * bitDepth) / 8);
  if (raw.length < height * (srcStride + 1)) throw new Error('PNG image data is truncated');

  const pixels = Buffer.alloc(width * height * 4);
  let rawPos = 0;

  const curLine = Buffer.alloc(srcStride);
  const prevLine = Buffer.alloc(srcStride);

  // One sample of the current row, scaled to 0-255 (palette index stays raw).
  const sampleMax = (1 << Math.min(bitDepth, 8)) - 1;
  const sample = (x: number, channel: number): number => {
    if (bitDepth === 8) return curLine[x * srcChannels + channel]!;
    if (bitDepth === 16) return curLine[(x * srcChannels + channel) * 2]!;
    const bitPos = x * bitDepth;
    const byte = curLine[bitPos >> 3]!;
    return (byte >> (8 - bitDepth - (bitPos & 7))) & sampleMax;
  };
  // tRNS for grayscale and RGB names one fully transparent color (16-bit values).
  const trnsGray = colorType === 0 && trns && trns.length >= 2 ? trns.readUInt16BE(0) : -1;
  const trnsRgb =
    colorType === 2 && trns && trns.length >= 6
      ? [trns.readUInt16BE(0), trns.readUInt16BE(2), trns.readUInt16BE(4)]
      : undefined;
  const raw16 = (x: number, channel: number): number =>
    bitDepth === 16 ? curLine.readUInt16BE((x * srcChannels + channel) * 2) : sample(x, channel);

  for (let y = 0; y < height; y++) {
    const filterType = raw[rawPos++]!;
    if (filterType > 4) throw new Error(`Unsupported PNG filter type: ${filterType}`);

    for (let x = 0; x < srcStride; x++) {
      const rawByte = raw[rawPos + x]!;
      const a = x >= bpp ? curLine[x - bpp]! : 0;
      const b = prevLine[x]!;
      const c = x >= bpp ? prevLine[x - bpp]! : 0;

      let val = rawByte;
      switch (filterType) {
        case 0:
          break;
        case 1:
          val += a;
          break;
        case 2:
          val += b;
          break;
        case 3:
          val += Math.floor((a + b) / 2);
          break;
        case 4:
          val += paeth(a, b, c);
          break;
      }
      curLine[x] = val & 0xff;
    }
    rawPos += srcStride;

    for (let x = 0; x < width; x++) {
      const di = (y * width + x) * 4;
      if (colorType === 3) {
        const idx = sample(x, 0);
        if (idx * 3 + 2 >= palette!.length) throw new Error('PNG palette index out of range');
        pixels[di] = palette![idx * 3]!;
        pixels[di + 1] = palette![idx * 3 + 1]!;
        pixels[di + 2] = palette![idx * 3 + 2]!;
        pixels[di + 3] = trns && idx < trns.length ? trns[idx]! : 255;
      } else if (colorType === 0 || colorType === 4) {
        const g = subByte ? Math.round((sample(x, 0) * 255) / sampleMax) : sample(x, 0);
        pixels[di] = g;
        pixels[di + 1] = g;
        pixels[di + 2] = g;
        if (colorType === 4) pixels[di + 3] = sample(x, 1);
        else pixels[di + 3] = raw16(x, 0) === trnsGray ? 0 : 255;
      } else {
        pixels[di] = sample(x, 0);
        pixels[di + 1] = sample(x, 1);
        pixels[di + 2] = sample(x, 2);
        if (colorType === 6) pixels[di + 3] = sample(x, 3);
        else if (
          trnsRgb &&
          raw16(x, 0) === trnsRgb[0] &&
          raw16(x, 1) === trnsRgb[1] &&
          raw16(x, 2) === trnsRgb[2]
        ) {
          pixels[di + 3] = 0;
        } else pixels[di + 3] = 255;
      }
    }

    curLine.copy(prevLine);
    curLine.fill(0);
  }

  return { width, height, pixels };
}

export function decodeJPEG(buf: Buffer): ImageData {
  const decoded = jpeg.decode(buf, { useTArray: true, formatAsRGBA: true });
  return { width: decoded.width, height: decoded.height, pixels: Buffer.from(decoded.data) };
}

export function decodeImage(buf: Buffer): ImageData {
  const format = detectFormat(buf);
  if (format === 'png') return decodePNG(buf);
  if (format === 'jpeg') return decodeJPEG(buf);
  if (format === 'webp') throw new Error('WebP images are not supported; convert to PNG or JPEG.');
  throw new Error('Unsupported image format: the file is not a PNG or JPEG image.');
}

export function encodeJPEG(img: ImageData, quality = 92): Buffer {
  return Buffer.from(
    jpeg.encode({ width: img.width, height: img.height, data: img.pixels }, quality).data
  );
}

const crcTable = (() => {
  const t = new Uint32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    t[n] = c;
  }
  return t;
})();

function crc32(buf: Buffer): number {
  let c = 0xffffffff;
  for (let i = 0; i < buf.length; i++) c = crcTable[(c ^ buf[i]!) & 0xff]! ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}

export function encodePNG(width: number, height: number, pixels: Buffer): Buffer {
  const chunks: Buffer[] = [];

  function addChunk(type: string, data: Buffer): void {
    const typeBuf = Buffer.from(type, 'ascii');
    const lenBuf = Buffer.alloc(4);
    lenBuf.writeUInt32BE(data.length);
    const crcBuf = Buffer.alloc(4);
    crcBuf.writeUInt32BE(crc32(Buffer.concat([typeBuf, data])));
    chunks.push(lenBuf, typeBuf, data, crcBuf);
  }

  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(width, 0);
  ihdr.writeUInt32BE(height, 4);
  ihdr[8] = 8;
  ihdr[9] = 6;
  addChunk('IHDR', ihdr);

  const stride = width * 4;
  const rawBuf = Buffer.alloc(height * (1 + stride));
  for (let y = 0; y < height; y++) {
    rawBuf[y * (1 + stride)] = 0;
    pixels.copy(rawBuf, y * (1 + stride) + 1, y * stride, y * stride + stride);
  }
  addChunk('IDAT', deflateSync(rawBuf));

  addChunk('IEND', Buffer.alloc(0));

  return Buffer.concat([PNG_SIG, ...chunks]);
}
