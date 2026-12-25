import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { getBudgetStatus, releaseReservation, reserveBudget } from '../budget';
import { closeDb } from '../db';

const keys = [
  'DATABASE_PATH',
  'DAILY_RUN_LIMIT',
  'DAILY_TOKEN_LIMIT',
  'BUDGET_RESERVATION_TTL_MS',
] as const;

const original = Object.fromEntries(keys.map((key) => [key, process.env[key]]));

beforeEach(() => {
  closeDb();
  process.env.DATABASE_PATH = ':memory:';
  process.env.DAILY_RUN_LIMIT = '1';
  process.env.DAILY_TOKEN_LIMIT = '0';
  process.env.BUDGET_RESERVATION_TTL_MS = '60000';
});

afterEach(() => {
  closeDb();
  for (const key of keys) {
    if (original[key] === undefined) delete process.env[key];
    else process.env[key] = original[key];
  }
});

describe('budget reservations', () => {
  it('atomically reserves run slots and releases them', () => {
    const now = Date.now();
    const first = reserveBudget('run-1', 0, now);
    expect(first.allowed).toBe(true);
    expect(first.reservedRuns).toBe(1);
    expect(first.remainingRuns).toBe(0);

    const second = reserveBudget('run-2', 0, now + 1);
    expect(second.allowed).toBe(false);
    expect(second.reservedRuns).toBe(1);

    releaseReservation('run-1');
    const third = reserveBudget('run-3', 0, now + 2);
    expect(third.allowed).toBe(true);
    expect(third.reservedRuns).toBe(1);
  });

  it('reserves estimated tokens and respects the token limit', () => {
    process.env.DAILY_RUN_LIMIT = '0';
    process.env.DAILY_TOKEN_LIMIT = '1000';
    const now = Date.now();
    const first = reserveBudget('run-1', 800, now);
    expect(first.allowed).toBe(true);
    expect(first.reservedTokens).toBe(800);

    const second = reserveBudget('run-2', 800, now + 1);
    expect(second.allowed).toBe(false);
    expect(second.remainingTokens).toBe(200);

    releaseReservation('run-1');
    const third = reserveBudget('run-3', 800, now + 2);
    expect(third.allowed).toBe(true);
    expect(third.reservedTokens).toBe(800);
  });

  it('does not count expired reservations', () => {
    const now = Date.now();
    expect(reserveBudget('run-1', 0, now).allowed).toBe(true);
    const afterTtl = now + 60_001;
    expect(getBudgetStatus(afterTtl).reservedRuns).toBe(0);
    expect(reserveBudget('run-2', 0, afterTtl).allowed).toBe(true);
  });
});
