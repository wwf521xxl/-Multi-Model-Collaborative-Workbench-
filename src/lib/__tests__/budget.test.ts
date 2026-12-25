import { afterEach, describe, expect, it } from 'vitest';
import { budgetConfig, budgetDeniedMessage } from '../budget';

afterEach(() => {
  delete process.env.DAILY_RUN_LIMIT;
  delete process.env.DAILY_TOKEN_LIMIT;
});

describe('budget config', () => {
  it('uses safe defaults when env variables are absent', () => {
    const config = budgetConfig();
    expect(config.maxRuns).toBe(300);
    expect(config.maxTokens).toBe(1000000);
    expect(config.windowMs).toBe(24 * 60 * 60 * 1000);
  });

  it('supports explicit values and zero as unlimited', () => {
    process.env.DAILY_RUN_LIMIT = '15';
    process.env.DAILY_TOKEN_LIMIT = '0';
    const config = budgetConfig();
    expect(config.maxRuns).toBe(15);
    expect(config.maxTokens).toBe(0);
  });

  it('falls back on invalid or negative values', () => {
    process.env.DAILY_RUN_LIMIT = 'not-a-number';
    process.env.DAILY_TOKEN_LIMIT = '-5';
    const config = budgetConfig();
    expect(config.maxRuns).toBe(300);
    expect(config.maxTokens).toBe(1000000);
  });

  it('builds a readable denial message', () => {
    const message = budgetDeniedMessage({
      windowHours: 24,
      maxRuns: 200,
      maxTokens: 600000,
      usedRuns: 200,
      usedTokens: 12345,
      reservedRuns: 0,
      reservedTokens: 0,
      remainingRuns: 0,
      remainingTokens: 587655,
      allowed: false,
    });
    expect(message).toContain('200/200 次运行');
    expect(message).toContain('12345/600000 tokens');
  });
});
