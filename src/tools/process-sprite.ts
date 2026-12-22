import { readFile, writeFile, mkdir } from 'fs/promises';
import { dirname, extname, resolve } from 'path';
import { decodeImage, encodePNG } from '../pipeline/png.js';
import { processSprite, splitAndProcess, snapToPixelArtSize } from '../pipeline/image-ops.js';
import {
  asArgs,
  requireString,
  optionalString,
  optionalNumber,
  optionalStringArray,
} from '../utils/validate.js';
import { forgeResponse, errorResponse } from '../utils/response-helpers.js';
import { log } from '../utils/logger.js';
import type { McpToolResponse, ForgeResult } from '../types/common.js';

export const processSpriteTool = {
  name: 'process_sprite',
  description:
    'Post-process an existing PNG or JPEG image into a clean sprite. Handles background removal, auto-crop, square padding, pixel-art downscale (longest side 64 px by default, see "size") and sprite sheet splitting. Never overwrites the input unless outputPath names it. Use this for images from external sources that need processing.',
  inputSchema: {
    type: 'object',
    properties: {
      inputPath: {
        type: 'string',
        description: 'Path to the input PNG file',
      },
      outputPath: {
        type: 'string',
        description:
          'Output path (default: the input name with "-processed" added, e.g. "hero.png" → "hero-processed.png"; the input file is not overwritten). For split mode: prefix for frame files (e.g. "assets/snake" → "assets/snake-head.png")',
      },
      size: {
        type: 'number',
        description:
          'Longest side of the output in pixels; larger results are downscaled to it. Snaps to the nearest standard size (16, 24, 32, 48, 64, 96, 128). Default: 64, or 128 per sprite in split mode. Set to 0 to keep the original resolution.',
      },
      threshold: {
        type: 'number',
        description:
          'Color detection threshold 0-255 used to find sprite boundaries in split mode (default: 40). Has no effect without split.',
      },
      square: {
        type: 'boolean',
        description: 'Pad output to square (default: false)',
      },
      padding: {
        type: 'number',
        description: 'Padding around content in pixels (default: 2)',
      },
      split: {
        type: 'boolean',
        description: 'Split sprite sheet into individual sprites by detecting content boundaries',
      },
      names: {
        type: 'array',
        items: { type: 'string' },
        description: 'Names for split sprites (default: 0, 1, 2, ...)',
      },
      skipCrop: {
        type: 'boolean',
        description: 'Skip auto-crop step',
      },
      skipTransparent: {
        type: 'boolean',
        description: 'Skip background removal step',
      },
    },
    required: ['inputPath'],
  },
};

export async function handleProcessSprite(input: unknown): Promise<McpToolResponse> {
  try {
    const args = asArgs(input);
    const inputPath = requireString(args, 'inputPath');
    const outputPath = optionalString(args, 'outputPath');
    const threshold = optionalNumber(args, 'threshold', { min: 0, max: 255 });
    const square = (args.square as boolean) ?? false;
    const padding = optionalNumber(args, 'padding', { min: 0 });
    const sizeArg = optionalNumber(args, 'size', { min: 0 });
    const size = sizeArg === undefined ? undefined : snapToPixelArtSize(sizeArg);
    const split = (args.split as boolean) ?? false;
    const names = optionalStringArray(args, 'names');
    const skipCrop = (args.skipCrop as boolean) ?? false;
    const skipTransparent = (args.skipTransparent as boolean) ?? false;

    log(`Processing: ${inputPath}`);

    const buf = await readFile(resolve(inputPath));
    const img = decodeImage(buf);
    log(`Input: ${img.width}x${img.height}`);

    if (split) {
      const frames = splitAndProcess(img, { threshold, padding, square, maxSize: size });
      log(`Split into ${frames.length} sprites`);

      const inExt = extname(inputPath);
      const outBase = outputPath ?? (inExt ? inputPath.slice(0, -inExt.length) : inputPath);
      const results: ForgeResult[] = [];

      for (let i = 0; i < frames.length; i++) {
        const frame = frames[i]!;
        const name = names?.[i] ?? String(i);
        const framePath = `${outBase}-${name}.png`;
        const absPath = resolve(framePath);

        await mkdir(dirname(absPath), { recursive: true });
        const pngBuf = encodePNG(frame.width, frame.height, frame.pixels);
        await writeFile(absPath, pngBuf);

        results.push({
          path: framePath,
          width: frame.width,
          height: frame.height,
          size: pngBuf.length,
        });
      }

      return forgeResponse(results);
    } else {
      const processed = processSprite(img, {
        threshold,
        padding,
        square,
        skipCrop,
        skipTransparent,
        size,
      });

      const finalPath = outputPath ?? defaultOutputPath(inputPath);
      const absPath = resolve(finalPath);
      await mkdir(dirname(absPath), { recursive: true });
      const pngBuf = encodePNG(processed.width, processed.height, processed.pixels);
      await writeFile(absPath, pngBuf);

      const result: ForgeResult = {
        path: finalPath,
        width: processed.width,
        height: processed.height,
        size: pngBuf.length,
      };

      log(`Saved: ${finalPath} (${processed.width}x${processed.height})`);
      return forgeResponse([result]);
    }
  } catch (err) {
    return errorResponse(err instanceof Error ? err : new Error(String(err)));
  }
}

/** "dir/hero.png" → "dir/hero-processed.png"; the output is always a PNG. */
function defaultOutputPath(inputPath: string): string {
  const ext = extname(inputPath);
  const base = ext ? inputPath.slice(0, -ext.length) : inputPath;
  return `${base}-processed.png`;
}
