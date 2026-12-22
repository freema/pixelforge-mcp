import { deflateSync } from 'zlib';
import jpeg from 'jpeg-js';
import { vi } from 'vitest';
import { encodePNG } from '../../src/pipeline/png.js';

/** RGBA sprite: a colored square on a flat background. */
export function spritePixels(
  size: number,
  bg: [number, number, number] = [0, 0, 0],
  fg: [number, number, number] = [220, 60, 60]
): Buffer {
  const pixels = Buffer.alloc(size * size * 4);
  const from = Math.floor(size / 4);
  const to = Math.floor((size * 3) / 4);
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const inside = x >= from && x < to && y >= from && y < to;
      const c = inside ? fg : bg;
      const i = (y * size + x) * 4;
      pixels[i] = c[0];
      pixels[i + 1] = c[1];
      pixels[i + 2] = c[2];
      pixels[i + 3] = 255;
    }
  }
  return pixels;
}

export function spritePng(size = 256): Buffer {
  return encodePNG(size, size, spritePixels(size));
}

export function spriteJpeg(size = 64): Buffer {
  return Buffer.from(
    jpeg.encode({ width: size, height: size, data: spritePixels(size, [20, 40, 90]) }, 90).data
  );
}

function crc32(buf: Buffer): number {
  let c = 0xffffffff;
  for (const byte of buf) {
    c ^= byte;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
  }
  return (c ^ 0xffffffff) >>> 0;
}

function chunk(type: string, data: Buffer): Buffer {
  const typeBuf = Buffer.from(type, 'ascii');
  const len = Buffer.alloc(4);
  len.writeUInt32BE(data.length);
  const crc = Buffer.alloc(4);
  crc.writeUInt32BE(crc32(Buffer.concat([typeBuf, data])));
  return Buffer.concat([len, typeBuf, data, crc]);
}

/** Build a PNG from already packed, unfiltered scanlines. */
export function rawPng(opts: {
  width: number;
  height: number;
  bitDepth: number;
  colorType: number;
  rows: Buffer[];
  palette?: number[];
  trns?: number[];
  interlace?: number;
}): Buffer {
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(opts.width, 0);
  ihdr.writeUInt32BE(opts.height, 4);
  ihdr[8] = opts.bitDepth;
  ihdr[9] = opts.colorType;
  ihdr[12] = opts.interlace ?? 0;
  const raw = Buffer.concat(opts.rows.map((row) => Buffer.concat([Buffer.from([0]), row])));
  const chunks = [chunk('IHDR', ihdr)];
  if (opts.palette) chunks.push(chunk('PLTE', Buffer.from(opts.palette)));
  if (opts.trns) chunks.push(chunk('tRNS', Buffer.from(opts.trns)));
  chunks.push(chunk('IDAT', deflateSync(raw)), chunk('IEND', Buffer.alloc(0)));
  return Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), ...chunks]);
}

export interface FetchCall {
  url: string;
  headers: Record<string, string>;
  body: {
    contents: Array<{ parts: Array<{ text?: string; inlineData?: { mimeType: string } }> }>;
  };
}

/**
 * Replace global fetch with a fake Gemini endpoint. `responder` gets the
 * 0-based call number and returns the image to send back, or throws.
 */
export function mockGemini(
  responder: (call: number) => { data: Buffer; mimeType: string } | Response = () => ({
    data: spritePng(),
    mimeType: 'image/png',
  })
): { calls: FetchCall[] } {
  const calls: FetchCall[] = [];
  vi.stubGlobal(
    'fetch',
    vi.fn(async (url: string | URL, init?: RequestInit) => {
      calls.push({
        url: String(url),
        headers: (init?.headers ?? {}) as Record<string, string>,
        body: JSON.parse(String(init?.body)),
      });
      const out = responder(calls.length - 1);
      if (out instanceof Response) return out;
      return new Response(
        JSON.stringify({
          candidates: [
            {
              content: {
                parts: [
                  { inlineData: { mimeType: out.mimeType, data: out.data.toString('base64') } },
                ],
              },
            },
          ],
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } }
      );
    })
  );
  return { calls };
}

export function promptText(call: FetchCall): string {
  return call.body.contents[0]!.parts.map((p) => p.text ?? '').join('');
}
