import { writeFile, mkdir } from 'fs/promises';
import { dirname, extname, resolve } from 'path';
import { decodeImage, detectFormat, encodeJPEG, encodePNG } from '../pipeline/png.js';
import type { ForgeResult } from '../types/common.js';

const EXT_FORMAT: Record<string, 'png' | 'jpeg' | 'webp'> = {
  '.png': 'png',
  '.jpg': 'jpeg',
  '.jpeg': 'jpeg',
  '.webp': 'webp',
};
const FORMAT_EXT = { png: '.png', jpeg: '.jpg', webp: '.webp' } as const;

/**
 * Save an image returned by the model so that the bytes match the file
 * extension. The model may answer with JPEG when a .png path was asked for:
 * the image is then converted. When it cannot be converted (WebP), the file is
 * saved under its real extension and the returned path says so.
 */
export async function saveGeneratedImage(imgBuf: Buffer, outputPath: string): Promise<ForgeResult> {
  const actual = detectFormat(imgBuf);
  const ext = extname(outputPath).toLowerCase();
  const wanted = EXT_FORMAT[ext] ?? 'png';

  let data = imgBuf;
  let finalPath = outputPath;
  let width = 0;
  let height = 0;

  if (actual === 'png' || actual === 'jpeg') {
    const decoded = decodeImage(imgBuf);
    width = decoded.width;
    height = decoded.height;
    if (actual !== wanted) {
      if (wanted === 'png') data = encodePNG(decoded.width, decoded.height, decoded.pixels);
      else if (wanted === 'jpeg') data = encodeJPEG(decoded);
      else finalPath = replaceExt(outputPath, ext, FORMAT_EXT[actual]);
    }
  } else if (actual === 'webp') {
    if (wanted !== 'webp') finalPath = replaceExt(outputPath, ext, FORMAT_EXT.webp);
  } else {
    throw new Error('The model returned data that is not a PNG, JPEG or WebP image.');
  }

  const absPath = resolve(finalPath);
  await mkdir(dirname(absPath), { recursive: true });
  await writeFile(absPath, data);
  return { path: finalPath, width, height, size: data.length };
}

function replaceExt(path: string, oldExt: string, newExt: string): string {
  return (oldExt ? path.slice(0, -oldExt.length) : path) + newExt;
}
