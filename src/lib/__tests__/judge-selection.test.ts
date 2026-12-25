import { afterEach, describe, expect, it } from 'vitest';
import { getJudgeEngine, getJudgeRuntimeStatus } from '../engines';
import type { EngineConfig } from '../types';

function engine(id: string, role: EngineConfig['role']): EngineConfig {
  return {
    id,
    name: id,
    shortName: id,
    model: `${id}-model`,
    vendor: id === 'qwen' ? '阿里云' : 'DeepSeek',
    role,
    description: '',
    badge: '',
    accent: 'cyan',
    capabilities: [],
    baseUrl: 'http://localhost',
    apiKeyEnv: `${id.toUpperCase()}_API_KEY`,
    apiKey: 'test-key',
    configured: true,
    maxTokens: 100,
    timeoutMs: 1000,
    priceInputPerM: null,
    priceOutputPerM: null,
  };
}

const flash = engine('flash', 'fast');
const pro = engine('pro', 'quality');
const qwen = engine('qwen', 'general');

const originalJudge = process.env.JUDGE_ENGINE;

afterEach(() => {
  if (originalJudge === undefined) delete process.env.JUDGE_ENGINE;
  else process.env.JUDGE_ENGINE = originalJudge;
});

describe('judge selection diagnostics', () => {
  it('uses the configured qwen judge independently of text-fuse candidates', () => {
    process.env.JUDGE_ENGINE = 'qwen';
    const selection = getJudgeEngine([flash, pro], [flash, pro, qwen]);
    expect(selection).toMatchObject({
      engine: qwen,
      overlapsCandidates: false,
      fallback: false,
      configuredJudgeId: 'qwen',
    });
  });

  it('reports a fallback and overlap when the configured judge is unavailable', () => {
    process.env.JUDGE_ENGINE = 'qwen';
    const selection = getJudgeEngine([flash, pro], [flash, pro]);
    expect(selection).toMatchObject({
      engine: pro,
      overlapsCandidates: true,
      fallback: true,
      configuredJudgeId: 'qwen',
    });
  });

  it('surfaces the effective judge and degraded state for health and reports', () => {
    process.env.JUDGE_ENGINE = 'qwen';
    const healthy = getJudgeRuntimeStatus([flash, pro, qwen]);
    expect(healthy).toMatchObject({
      configuredId: 'qwen',
      effectiveId: 'qwen',
      fallback: false,
      independent: true,
      degraded: false,
      textCandidates: ['flash', 'pro'],
    });

    const degraded = getJudgeRuntimeStatus([flash, pro]);
    expect(degraded).toMatchObject({
      configuredId: 'qwen',
      effectiveId: 'pro',
      fallback: true,
      overlapsCandidates: true,
      independent: false,
      degraded: true,
      textCandidates: ['flash', 'pro'],
    });
  });

  it('selects Pro as the independent fallback for hedge candidates Flash + Qwen', () => {
    process.env.JUDGE_ENGINE = 'qwen';
    const selection = getJudgeEngine([flash, qwen], [flash, pro, qwen]);
    expect(selection).toMatchObject({
      engine: pro,
      overlapsCandidates: false,
      fallback: true,
      configuredJudgeId: 'qwen',
    });
  });

  it('prefers an independent fallback when the configured judge is a candidate', () => {
    process.env.JUDGE_ENGINE = 'pro';
    const selection = getJudgeEngine([pro, flash], [flash, pro, qwen]);
    expect(selection).toMatchObject({
      engine: qwen,
      overlapsCandidates: false,
      fallback: true,
      configuredJudgeId: 'pro',
    });
  });

  it('keeps an overlapping configured judge only when no independent model exists', () => {
    process.env.JUDGE_ENGINE = 'qwen';
    const selection = getJudgeEngine([flash, pro, qwen], [flash, pro, qwen]);
    expect(selection).toMatchObject({
      engine: qwen,
      overlapsCandidates: true,
      fallback: false,
      configuredJudgeId: 'qwen',
    });
  });
});
