/** Argument checks that run before any paid API call. */

export const MAX_FRAMES = 16;

export function asArgs(input: unknown): Record<string, unknown> {
  if (!input || typeof input !== 'object' || Array.isArray(input)) {
    throw new Error('Tool arguments must be an object');
  }
  return input as Record<string, unknown>;
}

export function requireString(args: Record<string, unknown>, key: string): string {
  const value = args[key];
  if (typeof value !== 'string' || value.trim() === '') {
    throw new Error(`"${key}" is required and must be a non-empty string`);
  }
  return value;
}

export function optionalString(args: Record<string, unknown>, key: string): string | undefined {
  const value = args[key];
  if (value === undefined || value === null) return undefined;
  if (typeof value !== 'string') throw new Error(`"${key}" must be a string`);
  return value;
}

export function optionalNumber(
  args: Record<string, unknown>,
  key: string,
  opts: { min?: number; max?: number; integer?: boolean } = {}
): number | undefined {
  const value = args[key];
  if (value === undefined || value === null) return undefined;
  if (typeof value !== 'number' || !Number.isFinite(value)) {
    throw new Error(`"${key}" must be a number`);
  }
  if (opts.integer && !Number.isInteger(value)) throw new Error(`"${key}" must be a whole number`);
  if (opts.min !== undefined && value < opts.min) {
    throw new Error(`"${key}" must be at least ${opts.min}`);
  }
  if (opts.max !== undefined && value > opts.max) {
    throw new Error(`"${key}" must be at most ${opts.max}`);
  }
  return value;
}

export function optionalStringArray(
  args: Record<string, unknown>,
  key: string
): string[] | undefined {
  const value = args[key];
  if (value === undefined || value === null) return undefined;
  if (!Array.isArray(value) || value.some((v) => typeof v !== 'string' || v.trim() === '')) {
    throw new Error(`"${key}" must be an array of non-empty strings`);
  }
  return value as string[];
}
