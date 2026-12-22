import type { ModelDef } from '../types/common.js';

// Model IDs verified against https://ai.google.dev/gemini-api/docs/models and
// https://ai.google.dev/gemini-api/docs/deprecations on 2026-12-22.
const NANO_BANANA_PRO: ModelDef = {
  id: 'gemini-3-pro-image',
  engine: 'gemini',
  description: 'Nano Banana Pro (Gemini 3 Pro Image) — best quality',
};
const NANO_BANANA_2: ModelDef = {
  id: 'gemini-3.1-flash-image',
  engine: 'gemini',
  description: 'Nano Banana 2 (Gemini 3.1 Flash Image) — fast, reliable',
};
const NANO_BANANA_2_LITE: ModelDef = {
  id: 'gemini-3.1-flash-lite-image',
  engine: 'gemini',
  description: 'Nano Banana 2 Lite (Gemini 3.1 Flash Lite Image) — lowest latency',
};
const NANO_BANANA_21: ModelDef = {
  id: 'gemini-nano-banana-2.1',
  engine: 'gemini',
  description: 'Nano Banana 2.1 — high-efficiency generation and editing',
};
const NANO_BANANA_3: ModelDef = {
  id: 'gemini-nano-banana-3',
  engine: 'gemini',
  description: 'Nano Banana 3 — newest image model',
};
const GEMINI_25: ModelDef = {
  id: 'gemini-2.5-flash-image',
  engine: 'gemini',
  description: 'Gemini 2.5 Flash Image — legacy, Google shuts it down on 2027-03-15',
};

export const MODELS: Record<string, ModelDef> = {
  'nano-banana': NANO_BANANA_PRO,
  banana: NANO_BANANA_PRO,
  'nano-banana-pro': NANO_BANANA_PRO,
  'gemini-pro': NANO_BANANA_PRO,
  pro: NANO_BANANA_PRO,
  'banana-2': NANO_BANANA_2,
  'nano-banana-2': NANO_BANANA_2,
  'gemini-flash': NANO_BANANA_2,
  flash: NANO_BANANA_2,
  'flash-lite': NANO_BANANA_2_LITE,
  'nano-banana-2.1': NANO_BANANA_21,
  'banana-3': NANO_BANANA_3,
  'nano-banana-3': NANO_BANANA_3,
  'gemini-25': GEMINI_25,
  'gemini-flash-25': GEMINI_25,
  '25': GEMINI_25,
};

export const MODEL_ALIASES = Object.keys(MODELS);
export const DEFAULT_MODEL = 'nano-banana';

// A model ID becomes part of the request URL, so only the characters Google
// uses in model IDs are accepted.
const MODEL_ID_PATTERN = /^[a-z0-9][a-z0-9._-]{2,99}$/;

/**
 * Resolve an alias to its model, or take the value as a full model ID.
 * An unknown value is never replaced by the default model: it is passed
 * through to the API as-is, or rejected when it cannot be a model ID.
 */
export function resolveModel(nameOrAlias: string): ModelDef {
  const known = MODELS[nameOrAlias];
  if (known) return known;
  if (!MODEL_ID_PATTERN.test(nameOrAlias)) {
    throw new Error(
      `Invalid model "${nameOrAlias}". Use one of the aliases (${MODEL_ALIASES.join(', ')}) or a full Gemini model ID such as "${MODELS[DEFAULT_MODEL]!.id}".`
    );
  }
  return { id: nameOrAlias, engine: 'gemini', description: 'Custom model ID' };
}

/** The model ID a tool call will really use; reported back in tool responses. */
export function resolveModelId(nameOrAlias?: string): string {
  return resolveModel(nameOrAlias ?? DEFAULT_MODEL).id;
}
