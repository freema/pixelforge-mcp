import { generate } from '../engine/gemini.js';
import { buildThumbnailPrompt } from '../pipeline/prompt-builder.js';
import { forgeResponse, errorResponse } from '../utils/response-helpers.js';
import { log } from '../utils/logger.js';
import { MODEL_ALIASES, DEFAULT_MODEL, resolveModelId } from '../engine/models.js';
import { saveGeneratedImage } from '../utils/save-image.js';
import { asArgs, requireString, optionalString, optionalStringArray } from '../utils/validate.js';
import { VALID_STYLES } from '../pipeline/prompt-builder.js';
import type { McpToolResponse, Style, ForgeResult } from '../types/common.js';

export const forgeThumbnailTool = {
  name: 'forge_thumbnail',
  description:
    'Generate a pixel art game thumbnail/screenshot. Use reference images to match the visual style of actual in-game sprites. Best for store listings, game cards, and preview images.',
  inputSchema: {
    type: 'object',
    properties: {
      description: {
        type: 'string',
        description:
          'Scene description (e.g. "space shooter, cyan spaceship vs rows of colorful aliens, dark space")',
      },
      outputPath: {
        type: 'string',
        description: 'Output file path (e.g. "public/assets/games/invaders/thumbnail.png")',
      },
      references: {
        type: 'array',
        items: { type: 'string' },
        description:
          'Paths to actual game sprite PNGs — STRONGLY RECOMMENDED. The thumbnail will visually match these assets so the preview looks like the real game. Pass the main character, enemies, and key objects.',
      },
      aspect: {
        type: 'string',
        enum: ['1:1', '16:9', '9:16', '4:3', '3:4'],
        description: 'Aspect ratio (default: 4:3)',
      },
      style: {
        type: 'string',
        enum: VALID_STYLES,
        description: 'Visual style preset (default: clean)',
      },
      model: {
        type: 'string',
        description: `Model alias or full ID. Aliases: ${MODEL_ALIASES.join(', ')} (default: ${DEFAULT_MODEL})`,
      },
    },
    required: ['description', 'outputPath'],
  },
};

export async function handleForgeThumbnail(input: unknown): Promise<McpToolResponse> {
  try {
    const args = asArgs(input);
    const description = requireString(args, 'description');
    const outputPath = requireString(args, 'outputPath');
    const references = optionalStringArray(args, 'references');
    const aspect = optionalString(args, 'aspect') ?? '4:3';
    const style = (args.style as Style) ?? 'clean';
    const model = optionalString(args, 'model');
    const modelId = resolveModelId(model);

    const prompt = buildThumbnailPrompt(description, style);
    log(`Prompt: ${prompt}`);

    const images = await generate({ prompt, model, aspect, references });
    const imgBuf = Buffer.from(images[0]!.b64, 'base64');
    const result: ForgeResult = await saveGeneratedImage(imgBuf, outputPath);

    log(`Saved: ${result.path} (${result.width}x${result.height})`);
    return forgeResponse([result], { prompt, model: modelId });
  } catch (err) {
    return errorResponse(err instanceof Error ? err : new Error(String(err)));
  }
}
