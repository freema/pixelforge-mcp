import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { mkdtemp, rm, writeFile } from 'fs/promises';
import { tmpdir } from 'os';
import { join } from 'path';
import { generate } from '../../src/engine/gemini.js';
import { mockGemini, spritePng } from '../helpers/fixtures.js';

describe('generate', () => {
  let dir: string;

  beforeEach(async () => {
    dir = await mkdtemp(join(tmpdir(), 'pixelforge-gemini-'));
    vi.stubEnv('GEMINI_API_KEY', 'test-key-123');
  });

  afterEach(async () => {
    vi.unstubAllGlobals();
    vi.unstubAllEnvs();
    await rm(dir, { recursive: true, force: true });
  });

  it('sends the API key in a header, never in the URL', async () => {
    const { calls } = mockGemini();
    await generate({ prompt: 'a coin' });
    expect(calls).toHaveLength(1);
    expect(calls[0]!.url).not.toContain('test-key-123');
    expect(calls[0]!.url).not.toContain('key=');
    expect(calls[0]!.headers['x-goog-api-key']).toBe('test-key-123');
  });

  it('calls the model the alias stands for', async () => {
    const { calls } = mockGemini();
    await generate({ prompt: 'a coin', model: 'flash' });
    expect(calls[0]!.url).toContain('/models/gemini-3.1-flash-image:generateContent');
  });

  it('passes an unknown full model ID to the API unchanged', async () => {
    const { calls } = mockGemini();
    await generate({ prompt: 'a coin', model: 'gemini-9-future-image' });
    expect(calls[0]!.url).toContain('/models/gemini-9-future-image:generateContent');
  });

  it('rejects an invalid model before any request', async () => {
    const { calls } = mockGemini();
    await expect(generate({ prompt: 'a coin', model: 'not a model/../x' })).rejects.toThrow(
      /Invalid model/
    );
    expect(calls).toHaveLength(0);
  });

  it('does not send a reference that is not an image', async () => {
    const secret = join(dir, 'secret.png');
    await writeFile(secret, 'API_TOKEN=super-secret');
    const { calls } = mockGemini();
    await expect(generate({ prompt: 'a coin', references: [secret] })).rejects.toThrow(
      /not a PNG, JPEG or WebP image/
    );
    expect(calls).toHaveLength(0);
  });

  it('sends a real image reference with the MIME type of its content', async () => {
    const ref = join(dir, 'ref.jpg'); // PNG bytes under a .jpg name
    await writeFile(ref, spritePng(16));
    const { calls } = mockGemini();
    await generate({ prompt: 'a coin', references: [ref] });
    expect(calls[0]!.body.contents[0]!.parts[0]!.inlineData!.mimeType).toBe('image/png');
  });

  it('reports a timeout in plain words', async () => {
    vi.stubEnv('PIXELFORGE_TIMEOUT_MS', '20');
    vi.stubGlobal(
      'fetch',
      vi.fn(
        (_url: string, init?: RequestInit) =>
          new Promise((_resolve, reject) => {
            init?.signal?.addEventListener('abort', () => reject(init.signal!.reason));
          })
      )
    );
    await expect(generate({ prompt: 'a coin' })).rejects.toThrow(/did not answer within/);
  });

  it('names the model in an API error', async () => {
    mockGemini(() => new Response('{"error":"not found"}', { status: 404 }));
    await expect(generate({ prompt: 'a coin', model: 'gemini-9-future-image' })).rejects.toThrow(
      /404 \(model gemini-9-future-image\)/
    );
  });
});
