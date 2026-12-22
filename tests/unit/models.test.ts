import { describe, it, expect } from 'vitest';
import {
  resolveModel,
  resolveModelId,
  DEFAULT_MODEL,
  MODELS,
  MODEL_ALIASES,
} from '../../src/engine/models.js';

// IDs Google lists as shut down or does not list at all (deprecations page, 2026-12-22).
const RETIRED = [
  'nano-banana-pro-preview',
  'gemini-3.1-flash-image-preview',
  'gemini-3-pro-image-preview',
  'gemini-2.5-flash-image-preview',
  'gemini-2.0-flash-preview-image-generation',
];

describe('resolveModel', () => {
  it('resolves known aliases to current model IDs', () => {
    expect(resolveModel('nano-banana').id).toBe('gemini-3-pro-image');
    expect(resolveModel('banana').id).toBe('gemini-3-pro-image');
    expect(resolveModel('pro').id).toBe('gemini-3-pro-image');
    expect(resolveModel('flash').id).toBe('gemini-3.1-flash-image');
    expect(resolveModel('nano-banana-3').id).toBe('gemini-nano-banana-3');
    expect(resolveModel('25').id).toBe('gemini-2.5-flash-image');
  });

  it('has no alias that points to a retired model', () => {
    for (const alias of MODEL_ALIASES) {
      expect(RETIRED, alias).not.toContain(MODELS[alias]!.id);
    }
  });

  it('passes an unknown full model ID through instead of replacing it', () => {
    expect(resolveModel('gemini-9-future-image').id).toBe('gemini-9-future-image');
    expect(resolveModelId('gemini-9-future-image')).toBe('gemini-9-future-image');
  });

  it('rejects a value that cannot be a model ID', () => {
    expect(() => resolveModel('../v1/files?x=')).toThrow(/Invalid model/);
    expect(() => resolveModel('My Model')).toThrow(/Invalid model/);
    expect(() => resolveModel('')).toThrow(/Invalid model/);
  });

  it('DEFAULT_MODEL is a valid key', () => {
    expect(MODELS[DEFAULT_MODEL]).toBeDefined();
    expect(resolveModelId()).toBe(MODELS[DEFAULT_MODEL]!.id);
  });

  it('all aliases resolve to valid models', () => {
    for (const alias of MODEL_ALIASES) {
      const model = resolveModel(alias);
      expect(model.id).toBeTruthy();
      expect(model.engine).toBe('gemini');
    }
  });
});
