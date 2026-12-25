import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { closeDb, countRuns, getStats, listRuns, saveRun } from '../db';
import type { RunResult } from '../types';

const originalDatabasePath = process.env.DATABASE_PATH;

function run(
  runId: string,
  input: {
    status: RunResult['status'];
    createdAt: string;
    traceType?: 'fallback';
    complianceHits?: number;
    totalMs?: number;
    tokens?: number;
    inputText?: string;
  },
): RunResult {
  const hits = Array.from({ length: input.complianceHits || 0 }, (_, index) => ({
    category: 'CUSTOM' as const,
    rule: `rule-${index}`,
    severity: 'medium' as const,
    term: 'term',
    action: 'warn' as const,
  }));
  return {
    runId,
    caseId: 'copy',
    caseName: 'copy-case',
    mode: 'route',
    input: input.inputText || 'hello',
    rawInputLength: 5,
    status: input.status,
    finalText: 'ok',
    engineAnswers: [],
    compliance: {
      input: {
        phase: 'input',
        status: hits.length ? 'hit' : 'pass',
        hits,
        originalLength: 5,
        safeText: 'hello',
        notes: [],
      },
      output: null,
    },
    trace: input.traceType
      ? [
          {
            id: 'step-1',
            seq: 1,
            timestamp: input.createdAt,
            type: input.traceType,
            title: 'fallback',
            status: 'warn',
          },
        ]
      : [],
    metrics: {
      totalMs: input.totalMs ?? 1000,
      modelCalls: 1,
      promptTokens: 1,
      completionTokens: 1,
      totalTokens: input.tokens ?? 10,
    },
    notes: [],
    createdAt: input.createdAt,
  };
}

beforeEach(() => {
  closeDb();
  process.env.DATABASE_PATH = ':memory:';
});

afterEach(() => {
  closeDb();
  if (originalDatabasePath === undefined) delete process.env.DATABASE_PATH;
  else process.env.DATABASE_PATH = originalDatabasePath;
});

describe('run stats and paginated listing', () => {
  it('aggregates derived fallback/compliance signals without parsing trace JSON', () => {
    saveRun(
      run('run-success', {
        status: 'success',
        createdAt: '2026-12-25T10:00:00.000Z',
        traceType: 'fallback',
        complianceHits: 3,
        totalMs: 1200,
        tokens: 40,
      }),
      'normal',
    );
    saveRun(
      run('run-failed', {
        status: 'failed',
        createdAt: '2026-12-25T11:00:00.000Z',
        totalMs: 500,
        tokens: 10,
      }),
      'fault',
    );
    saveRun(
      run('run-blocked', {
        status: 'blocked',
        createdAt: '2026-12-25T12:00:00.000Z',
        tokens: 5,
      }),
      'compliance',
    );

    const stats = getStats();
    expect(stats).toMatchObject({
      totalRuns: 3,
      successRuns: 1,
      failedRuns: 1,
      blockedRuns: 1,
      avgLatencyMs: 1200,
      totalTokens: 55,
      failoverRuns: 1,
      complianceRuns: 1,
      complianceHits: 3,
    });
  });

  it('supports offset, search, and total counts for the logs page', () => {
    saveRun(run('run-a', { status: 'success', createdAt: '2026-12-25T10:00:00.000Z' }), 'normal');
    saveRun(
      run('run-b', {
        status: 'success',
        createdAt: '2026-12-25T11:00:00.000Z',
        inputText: 'special needle',
      }),
    );
    saveRun(run('run-c', { status: 'failed', createdAt: '2026-12-25T12:00:00.000Z' }), 'normal');

    expect(countRuns()).toBe(3);
    expect(countRuns({ search: 'needle' })).toBe(1);
    expect(listRuns({ search: 'needle' }).map((item) => item.id)).toEqual(['run-b']);
    expect(listRuns({ limit: 1, offset: 1 }).map((item) => item.id)).toEqual(['run-b']);
    expect(listRuns({ limit: 1, offset: 2 }).map((item) => item.id)).toEqual(['run-a']);
  });
});
