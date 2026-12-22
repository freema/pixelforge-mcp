import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { mkdtemp, rm, writeFile, readFile, readdir } from 'fs/promises';
import { tmpdir } from 'os';
import { join } from 'path';
import { handleProcessSprite } from '../../src/tools/process-sprite.js';
import { handleForgeSprite } from '../../src/tools/forge-sprite.js';
import { handleForgeBackground } from '../../src/tools/forge-background.js';
import { handleForgeThumbnail } from '../../src/tools/forge-thumbnail.js';
import { handleForgeItemKit } from '../../src/tools/forge-item-kit.js';
import { handleForgeAnimation } from '../../src/tools/forge-animation.js';
import { handleForgeTileset } from '../../src/tools/forge-tileset.js';
import { decodeImage, detectFormat } from '../../src/pipeline/png.js';
import { mockGemini, promptText, spriteJpeg, spritePng } from '../helpers/fixtures.js';
import type { McpToolResponse } from '../../src/types/common.js';

function text(res: McpToolResponse): string {
  return (res.content[0] as { text: string }).text;
}

describe('tools', () => {
  let dir: string;

  beforeEach(async () => {
    dir = await mkdtemp(join(tmpdir(), 'pixelforge-tools-'));
    vi.stubEnv('GEMINI_API_KEY', 'test-key-123');
  });

  afterEach(async () => {
    vi.unstubAllGlobals();
    vi.unstubAllEnvs();
    await rm(dir, { recursive: true, force: true });
  });

  describe('process_sprite', () => {
    it('does not overwrite the input when outputPath is missing', async () => {
      const input = join(dir, 'hero.png');
      const original = spritePng(256);
      await writeFile(input, original);

      const res = await handleProcessSprite({ inputPath: input });

      expect(res.isError).toBeUndefined();
      expect((await readFile(input)).equals(original)).toBe(true);
      const out = JSON.parse(text(res)).files[0];
      expect(out.path).toBe(join(dir, 'hero-processed.png'));
      expect(detectFormat(await readFile(out.path))).toBe('png');
    });

    it('keeps the resolution with size 0 and downscales to "size" otherwise', async () => {
      const input = join(dir, 'hero.png');
      await writeFile(input, spritePng(256));

      const keep = await handleProcessSprite({
        inputPath: input,
        outputPath: join(dir, 'keep.png'),
        size: 0,
        skipCrop: true,
        skipTransparent: true,
      });
      expect(JSON.parse(text(keep)).files[0].width).toBe(256);

      const small = await handleProcessSprite({
        inputPath: input,
        outputPath: join(dir, 'small.png'),
        size: 32,
        skipCrop: true,
        skipTransparent: true,
      });
      expect(JSON.parse(text(small)).files[0].width).toBe(32);
    });

    it('rejects a missing inputPath', async () => {
      const res = await handleProcessSprite({});
      expect(res.isError).toBe(true);
      expect(text(res)).toContain('"inputPath" is required');
    });
  });

  describe('validation before the paid call', () => {
    it.each([
      ['forge_sprite', handleForgeSprite, { description: 'a coin' }, 'outputPath'],
      ['forge_tileset', handleForgeTileset, { description: 'grass' }, 'outputPath'],
      [
        'forge_background',
        handleForgeBackground,
        { description: 'space', aspect: '1:1' },
        'outputPath',
      ],
      ['forge_thumbnail', handleForgeThumbnail, { description: 'space' }, 'outputPath'],
      ['forge_item_kit', handleForgeItemKit, { items: ['apple'] }, 'outputPrefix'],
      [
        'forge_animation',
        handleForgeAnimation,
        { description: 'slime', action: 'hop' },
        'outputPrefix',
      ],
    ])('%s without an output path makes no request', async (_name, handler, args, missing) => {
      const { calls } = mockGemini();
      const res = await handler(args);
      expect(res.isError).toBe(true);
      expect(text(res)).toContain(`"${missing}" is required`);
      expect(calls).toHaveLength(0);
    });

    it('forge_animation caps the number of frames', async () => {
      const { calls } = mockGemini();
      const res = await handleForgeAnimation({
        description: 'slime',
        action: 'hop',
        outputPrefix: join(dir, 'slime'),
        frames: 30,
      });
      expect(res.isError).toBe(true);
      expect(text(res)).toContain('"frames" must be at most 16');
      expect(calls).toHaveLength(0);
    });

    it('an invalid model makes no request', async () => {
      const { calls } = mockGemini();
      const res = await handleForgeSprite({
        description: 'a coin',
        outputPath: join(dir, 'coin.png'),
        model: 'no such model',
      });
      expect(res.isError).toBe(true);
      expect(text(res)).toContain('Invalid model');
      expect(calls).toHaveLength(0);
    });
  });

  it('reports the model that was really used', async () => {
    mockGemini();
    const viaAlias = await handleForgeSprite({
      description: 'a coin',
      outputPath: join(dir, 'a.png'),
      model: 'flash',
    });
    expect(JSON.parse(text(viaAlias)).model).toBe('gemini-3.1-flash-image');

    const viaId = await handleForgeSprite({
      description: 'a coin',
      outputPath: join(dir, 'b.png'),
      model: 'gemini-9-future-image',
    });
    expect(JSON.parse(text(viaId)).model).toBe('gemini-9-future-image');
  });

  it.each([
    ['forge_background', handleForgeBackground],
    ['forge_thumbnail', handleForgeThumbnail],
  ])(
    '%s saves real PNG data under a .png name when the model answers with JPEG',
    async (_n, handler) => {
      mockGemini(() => ({ data: spriteJpeg(64), mimeType: 'image/jpeg' }));
      const outputPath = join(dir, 'scene.png');
      const res = await handler({ description: 'deep space', outputPath, aspect: '1:1' });

      expect(res.isError).toBeUndefined();
      const saved = await readFile(outputPath);
      expect(detectFormat(saved)).toBe('png');
      const file = JSON.parse(text(res)).files[0];
      expect(file.width).toBe(64);
      expect(file.size).toBe(saved.length);
    }
  );

  it('forge_background keeps JPEG bytes for a .jpg path', async () => {
    mockGemini(() => ({ data: spriteJpeg(64), mimeType: 'image/jpeg' }));
    const outputPath = join(dir, 'scene.jpg');
    await handleForgeBackground({ description: 'deep space', outputPath, aspect: '1:1' });
    expect(detectFormat(await readFile(outputPath))).toBe('jpeg');
  });

  it('forge_item_kit puts the style and "pixel art" into the prompt', async () => {
    const { calls } = mockGemini(() => ({ data: spritePng(512), mimeType: 'image/png' }));
    const res = await handleForgeItemKit({
      items: ['red apple', 'banana'],
      outputPrefix: join(dir, 'fruit'),
      style: 'gameboy',
    });
    expect(res.isError).toBeUndefined();
    const prompt = promptText(calls[0]!);
    expect(prompt).toMatch(/pixel art/i);
    expect(prompt).toContain('Game Boy');
  });

  it('forge_animation lists the frames saved before a failure', async () => {
    const { calls } = mockGemini((call) =>
      call < 2
        ? { data: spritePng(256), mimeType: 'image/png' }
        : new Response('{"error":"quota"}', { status: 429 })
    );
    const prefix = join(dir, 'slime');
    const res = await handleForgeAnimation({
      description: 'green slime',
      action: 'hop',
      outputPrefix: prefix,
      frames: 4,
    });

    expect(calls).toHaveLength(3);
    expect(res.isError).toBe(true);
    const body = text(res);
    expect(body).toContain('Frame 3 of 4 failed');
    expect(body).toContain('429');
    expect(body).toContain(`${prefix}-frame-0.png`);
    expect(body).toContain(`${prefix}-frame-1.png`);
    expect((await readdir(dir)).sort()).toEqual(['slime-frame-0.png', 'slime-frame-1.png']);
    expect(decodeImage(await readFile(`${prefix}-frame-0.png`)).width).toBeGreaterThan(0);
  });
});
