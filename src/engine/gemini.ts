import { readFile, stat } from 'fs/promises';
import { resolve } from 'path';
import { resolveModel, DEFAULT_MODEL } from './models.js';
import { detectFormat } from '../pipeline/png.js';
import { log } from '../utils/logger.js';
import type { GeneratedImage } from '../types/common.js';

const BASE = 'https://generativelanguage.googleapis.com/v1beta/models';

function getApiKey(): string {
  const key = process.env.GEMINI_API_KEY;
  if (!key) throw new Error('GEMINI_API_KEY environment variable is not set');
  return key;
}

const DEFAULT_TIMEOUT_MS = 120_000;
const MAX_REFERENCE_BYTES = 15 * 1024 * 1024;

function getTimeoutMs(): number {
  const raw = Number(process.env.PIXELFORGE_TIMEOUT_MS);
  return Number.isFinite(raw) && raw > 0 ? raw : DEFAULT_TIMEOUT_MS;
}

const REFERENCE_MIME = { png: 'image/png', jpeg: 'image/jpeg', webp: 'image/webp' } as const;

interface RefImage {
  b64: string;
  mime: string;
  path: string;
}

/**
 * Read reference images. The content of every file is sent to the API, so a
 * file is accepted only when its signature says it is a PNG, JPEG or WebP
 * image; the extension is not trusted.
 */
export async function loadRefImages(paths: string[]): Promise<RefImage[]> {
  return Promise.all(
    paths.map(async (p) => {
      const abs = resolve(p);
      const info = await stat(abs).catch(() => null);
      if (!info || !info.isFile()) throw new Error(`Reference image not found: ${p}`);
      if (info.size > MAX_REFERENCE_BYTES) {
        throw new Error(`Reference image is larger than 15 MB: ${p}`);
      }
      const buf = await readFile(abs);
      const format = detectFormat(buf);
      if (format === 'unknown') {
        throw new Error(`Reference is not a PNG, JPEG or WebP image and was not sent: ${p}`);
      }
      return { b64: buf.toString('base64'), mime: REFERENCE_MIME[format], path: p };
    })
  );
}

async function generateViaGemini(
  prompt: string,
  modelId: string,
  count: number,
  refs: RefImage[],
  aspect?: string,
  systemInstruction?: string
): Promise<GeneratedImage[]> {
  const url = `${BASE}/${encodeURIComponent(modelId)}:generateContent`;
  const apiKey = getApiKey();

  const parts: unknown[] = [];
  for (const ref of refs) {
    parts.push({ inlineData: { mimeType: ref.mime, data: ref.b64 } });
  }
  parts.push({ text: prompt });

  if (refs.length) {
    log(`Reference images: ${refs.map((r) => r.path).join(', ')}`);
  }

  const generationConfig: Record<string, unknown> = {
    responseModalities: ['IMAGE'],
    candidateCount: count,
  };

  // Aspect ratio goes inside imageConfig per Gemini API docs
  if (aspect) {
    generationConfig.imageConfig = { aspectRatio: aspect };
    log(`Aspect ratio: ${aspect} (via imageConfig)`);
  }

  const requestBody: Record<string, unknown> = {
    contents: [{ parts }],
    generationConfig,
  };

  // System instruction for template-guided generation
  if (systemInstruction) {
    requestBody.systemInstruction = { parts: [{ text: systemInstruction }] };
    log(`System instruction: "${systemInstruction.slice(0, 80)}..."`);
  }

  const timeoutMs = getTimeoutMs();
  let res: Response;
  try {
    res = await fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'x-goog-api-key': apiKey },
      body: JSON.stringify(requestBody),
      signal: AbortSignal.timeout(timeoutMs),
    });
  } catch (err) {
    const name = err instanceof Error ? err.name : '';
    if (name === 'TimeoutError' || name === 'AbortError') {
      throw new Error(
        `Gemini API did not answer within ${Math.round(timeoutMs / 1000)} s (model ${modelId}). Set PIXELFORGE_TIMEOUT_MS to wait longer.`,
        { cause: err }
      );
    }
    throw err;
  }

  if (!res.ok) {
    const body = await res.text();
    throw new Error(`Gemini API ${res.status} (model ${modelId}): ${body}`);
  }

  const data = (await res.json()) as {
    candidates?: Array<{
      content?: { parts?: Array<{ inlineData?: { mimeType?: string; data?: string } }> };
    }>;
  };
  const images: GeneratedImage[] = [];

  for (const candidate of data.candidates ?? []) {
    for (const part of candidate.content?.parts ?? []) {
      if (part.inlineData?.mimeType?.startsWith('image/')) {
        images.push({
          b64: part.inlineData.data!,
          ext: part.inlineData.mimeType.split('/')[1] ?? 'png',
        });
      }
    }
  }

  return images;
}

export interface GenerateOptions {
  prompt: string;
  model?: string;
  aspect?: string;
  count?: number;
  references?: string[];
  systemInstruction?: string;
}

export async function generate(opts: GenerateOptions): Promise<GeneratedImage[]> {
  const modelDef = resolveModel(opts.model ?? DEFAULT_MODEL);
  const count = Math.min(4, Math.max(1, opts.count ?? 1));
  // Fail before anything is read or sent when the key is missing.
  getApiKey();

  log(`Generating: "${opts.prompt.slice(0, 80)}..."`);
  log(`Model: ${modelDef.id} | Count: ${count}`);

  const refs = opts.references?.length ? await loadRefImages(opts.references) : [];
  const images = await generateViaGemini(
    opts.prompt,
    modelDef.id,
    count,
    refs,
    opts.aspect,
    opts.systemInstruction
  );

  if (!images.length) {
    throw new Error(`No images returned by model ${modelDef.id}. Try a different model or prompt.`);
  }

  return images;
}
