import { describe, it, expect } from 'vitest';
import { encodePNG, decodePNG, decodeImage, detectFormat } from '../../src/pipeline/png.js';
import { rawPng } from '../helpers/fixtures.js';

describe('PNG encode/decode roundtrip', () => {
  it('encodes and decodes a small image', () => {
    const w = 4;
    const h = 4;
    const pixels = Buffer.alloc(w * h * 4);

    // Red pixel at (0,0)
    pixels[0] = 255;
    pixels[3] = 255;
    // Green pixel at (1,0)
    pixels[5] = 255;
    pixels[7] = 255;
    // Blue pixel at (0,1)
    pixels[w * 4 + 2] = 255;
    pixels[w * 4 + 3] = 255;

    const encoded = encodePNG(w, h, pixels);
    expect(encoded).toBeInstanceOf(Buffer);
    expect(encoded.length).toBeGreaterThan(0);

    const decoded = decodePNG(encoded);
    expect(decoded.width).toBe(w);
    expect(decoded.height).toBe(h);
    expect(decoded.pixels.length).toBe(w * h * 4);

    // Verify red pixel
    expect(decoded.pixels[0]).toBe(255);
    expect(decoded.pixels[1]).toBe(0);
    expect(decoded.pixels[2]).toBe(0);
    expect(decoded.pixels[3]).toBe(255);
  });

  it('preserves transparency', () => {
    const w = 2;
    const h = 2;
    const pixels = Buffer.alloc(w * h * 4);
    // Transparent pixel
    pixels[0] = 0;
    pixels[1] = 0;
    pixels[2] = 0;
    pixels[3] = 0;
    // Opaque white pixel
    pixels[4] = 255;
    pixels[5] = 255;
    pixels[6] = 255;
    pixels[7] = 255;

    const encoded = encodePNG(w, h, pixels);
    const decoded = decodePNG(encoded);
    expect(decoded.pixels[3]).toBe(0);
    expect(decoded.pixels[7]).toBe(255);
  });
});

describe('detectFormat', () => {
  it('detects PNG', () => {
    const png = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10, 0, 0]);
    expect(detectFormat(png)).toBe('png');
  });

  it('detects JPEG', () => {
    const jpeg = Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0x00]);
    expect(detectFormat(jpeg)).toBe('jpeg');
  });

  it('detects WebP', () => {
    const webp = Buffer.from('RIFF____WEBP', 'ascii');
    expect(detectFormat(webp)).toBe('webp');
  });

  it('returns unknown for random data', () => {
    const random = Buffer.from([1, 2, 3, 4, 5, 6, 7, 8]);
    expect(detectFormat(random)).toBe('unknown');
  });
});

describe('PNG color types', () => {
  it('decodes an 8-bit palette PNG with transparency', () => {
    const png = rawPng({
      width: 2,
      height: 1,
      bitDepth: 8,
      colorType: 3,
      palette: [255, 0, 0, 0, 0, 255],
      trns: [255, 0],
      rows: [Buffer.from([0, 1])],
    });
    const img = decodePNG(png);
    expect([...img.pixels]).toEqual([255, 0, 0, 255, 0, 0, 255, 0]);
  });

  it('decodes a 2-bit palette PNG', () => {
    const png = rawPng({
      width: 4,
      height: 1,
      bitDepth: 2,
      colorType: 3,
      palette: [0, 0, 0, 85, 85, 85, 170, 170, 170, 255, 255, 255],
      rows: [Buffer.from([0b00011011])],
    });
    const img = decodePNG(png);
    expect([0, 4, 8, 12].map((i) => img.pixels[i])).toEqual([0, 85, 170, 255]);
    expect(img.pixels[3]).toBe(255);
  });

  it('decodes 8-bit grayscale and grayscale with alpha', () => {
    const gray = decodePNG(
      rawPng({ width: 2, height: 1, bitDepth: 8, colorType: 0, rows: [Buffer.from([10, 200])] })
    );
    expect([...gray.pixels]).toEqual([10, 10, 10, 255, 200, 200, 200, 255]);

    const grayAlpha = decodePNG(
      rawPng({ width: 1, height: 1, bitDepth: 8, colorType: 4, rows: [Buffer.from([90, 128])] })
    );
    expect([...grayAlpha.pixels]).toEqual([90, 90, 90, 128]);
  });

  it('decodes 1-bit grayscale', () => {
    const img = decodePNG(
      rawPng({ width: 3, height: 1, bitDepth: 1, colorType: 0, rows: [Buffer.from([0b10100000])] })
    );
    expect([0, 4, 8].map((i) => img.pixels[i])).toEqual([255, 0, 255]);
  });

  it('decodes 16-bit RGB by its high bytes', () => {
    const img = decodePNG(
      rawPng({
        width: 1,
        height: 1,
        bitDepth: 16,
        colorType: 2,
        rows: [Buffer.from([0x12, 0x34, 0x56, 0x78, 0x9a, 0xbc])],
      })
    );
    expect([...img.pixels]).toEqual([0x12, 0x56, 0x9a, 255]);
  });

  it('rejects an interlaced PNG with a clear message', () => {
    const png = rawPng({
      width: 1,
      height: 1,
      bitDepth: 8,
      colorType: 6,
      interlace: 1,
      rows: [Buffer.from([1, 2, 3, 4])],
    });
    expect(() => decodePNG(png)).toThrow(/Interlaced/);
  });

  it('says plainly when a file is not an image', () => {
    expect(() => decodeImage(Buffer.from('hello world, this is text'))).toThrow(
      /not a PNG or JPEG image/
    );
  });
});
