import { afterEach, describe, expect, it } from 'vitest';
import {
  median,
  percentile95,
  summarizeJudgeScores,
} from '../experiment-aggregation';
import { getSampleSizes } from '../experiment-config';

const keys = [
  'EVAL_SAMPLE_NORMAL',
  'EVAL_SAMPLE_FAULT',
  'EVAL_SAMPLE_TAIL',
  'EVAL_SAMPLE_COMPLIANCE',
] as const;
const original = Object.fromEntries(keys.map((key) => [key, process.env[key]]));

afterEach(() => {
  for (const key of keys) {
    if (original[key] === undefined) delete process.env[key];
    else process.env[key] = original[key];
  }
});

describe('experiment aggregation and configuration', () => {
  it('computes median and nearest-rank p95 consistently', () => {
    expect(median([1, 3, 2])).toBe(2);
    expect(median([1, 2, 3, 4])).toBe(2.5);
    expect(percentile95([1, 2, 3, 4, 5])).toBe(5);
    expect(percentile95([])).toBe(0);
  });

  it('summarizes judge scores from a shared helper', () => {
    expect(summarizeJudgeScores([{ judgeScore: 90 }, {}, { judgeScore: 100 }])).toEqual({
      judgeScore: 95,
      judgeSamples: 2,
    });
    expect(summarizeJudgeScores([])).toEqual({ judgeScore: null, judgeSamples: 0 });
  });

  it('allows sample sizes to be configured without touching code', () => {
    process.env.EVAL_SAMPLE_NORMAL = '8';
    process.env.EVAL_SAMPLE_FAULT = '4';
    process.env.EVAL_SAMPLE_TAIL = '2';
    process.env.EVAL_SAMPLE_COMPLIANCE = '1';
    expect(getSampleSizes()).toEqual({ normal: 8, fault: 4, tail: 2, compliance: 1 });
  });
});
