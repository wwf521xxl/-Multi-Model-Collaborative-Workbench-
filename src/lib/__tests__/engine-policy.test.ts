import { describe, expect, it } from 'vitest';
import { selectFuseEngines, selectHedgeEngines } from '../engine-policy';

const flash = { id: 'flash', vendor: 'DeepSeek' };
const pro = { id: 'pro', vendor: 'DeepSeek' };
const qwen = { id: 'qwen', vendor: '阿里云' };
const glm = { id: 'glm', vendor: '智谱 AI' };

describe('cross-vendor engine policy', () => {
  it('keeps the two-model DeepSeek baseline when no second vendor is configured', () => {
    expect(selectHedgeEngines([flash, pro]).map((engine) => engine.id)).toEqual(['flash', 'pro']);
    expect(selectFuseEngines([flash, pro]).map((engine) => engine.id)).toEqual(['flash', 'pro']);
  });

  it('uses Qwen for hedge when a second vendor is available', () => {
    expect(selectHedgeEngines([flash, pro, qwen]).map((engine) => engine.id)).toEqual(['flash', 'qwen']);
  });

  it('includes Qwen in fuse and prefers distinct vendors', () => {
    expect(selectFuseEngines([flash, pro, qwen]).map((engine) => engine.id)).toEqual(['flash', 'pro', 'qwen']);
    expect(selectFuseEngines([flash, pro, qwen, glm]).map((engine) => engine.id)).toEqual(['pro', 'qwen', 'glm']);
  });

  it('can exclude the independent judge from text fusion candidates', () => {
    expect(selectFuseEngines([flash, pro, qwen], 'qwen').map((engine) => engine.id)).toEqual([
      'flash',
      'pro',
    ]);
  });

  it('handles an empty engine pool', () => {
    expect(selectHedgeEngines([])).toEqual([]);
    expect(selectFuseEngines([])).toEqual([]);
  });
});
