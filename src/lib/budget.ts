import { getDb } from './db';
import type { Mode } from './types';

const BUDGET_WINDOW_MS = 24 * 60 * 60 * 1000;
const DEFAULT_RUN_LIMIT = 300;
const DEFAULT_TOKEN_LIMIT = 1_000_000;
const DEFAULT_RESERVATION_TTL_MS = 10 * 60 * 1000;

export interface BudgetConfig {
  maxRuns: number;
  maxTokens: number;
  windowMs: number;
}

export interface BudgetStatus {
  windowHours: number;
  maxRuns: number;
  maxTokens: number;
  usedRuns: number;
  usedTokens: number;
  reservedRuns: number;
  reservedTokens: number;
  remainingRuns: number | null;
  remainingTokens: number | null;
  allowed: boolean;
}

function parseLimit(raw: string | undefined, fallback: number): number {
  if (raw === undefined || raw.trim() === '') return fallback;
  const parsed = Number(raw);
  if (!Number.isFinite(parsed) || parsed < 0) return fallback;
  return Math.floor(parsed);
}

export function budgetConfig(): BudgetConfig {
  return {
    maxRuns: parseLimit(process.env.DAILY_RUN_LIMIT, DEFAULT_RUN_LIMIT),
    maxTokens: parseLimit(process.env.DAILY_TOKEN_LIMIT, DEFAULT_TOKEN_LIMIT),
    windowMs: BUDGET_WINDOW_MS,
  };
}

function reservationTtlMs(): number {
  const raw = Number(process.env.BUDGET_RESERVATION_TTL_MS || DEFAULT_RESERVATION_TTL_MS);
  return Number.isFinite(raw) && raw > 0 ? Math.floor(raw) : DEFAULT_RESERVATION_TTL_MS;
}

export function getBudgetStatus(now: number = Date.now()): BudgetStatus {
  const config = budgetConfig();
  const db = getDb();
  const since = new Date(now - config.windowMs).toISOString();
  const nowIso = new Date(now).toISOString();
  const row = db
    .prepare('SELECT COUNT(*) AS runs, COALESCE(SUM(tokens), 0) AS tokens FROM runs WHERE created_at >= ?')
    .get(since) as { runs?: number; tokens?: number } | undefined;
  const reserved = db
    .prepare(
      'SELECT COUNT(*) AS runs, COALESCE(SUM(estimated_tokens), 0) AS tokens FROM budget_reservations WHERE expires_at > ?',
    )
    .get(nowIso) as { runs?: number; tokens?: number } | undefined;
  const usedRuns = Number(row?.runs || 0);
  const usedTokens = Number(row?.tokens || 0);
  const reservedRuns = Number(reserved?.runs || 0);
  const reservedTokens = Number(reserved?.tokens || 0);
  const totalRuns = usedRuns + reservedRuns;
  const totalTokens = usedTokens + reservedTokens;
  const runsAllowed = config.maxRuns <= 0 || totalRuns < config.maxRuns;
  const tokensAllowed = config.maxTokens <= 0 || totalTokens < config.maxTokens;

  return {
    windowHours: Math.round(config.windowMs / (60 * 60 * 1000)),
    maxRuns: config.maxRuns,
    maxTokens: config.maxTokens,
    usedRuns,
    usedTokens,
    reservedRuns,
    reservedTokens,
    remainingRuns: config.maxRuns > 0 ? Math.max(0, config.maxRuns - totalRuns) : null,
    remainingTokens: config.maxTokens > 0 ? Math.max(0, config.maxTokens - totalTokens) : null,
    allowed: runsAllowed && tokensAllowed,
  };
}

/**
 * Atomically reserve one run slot before starting model calls.
 *
 * The reservation is only an admission gate; it does not hold a SQLite write
 * lock while models are running. The route releases it in its finalizer.
 */
export function reserveBudget(
  runId: string,
  estimatedTokens: number = 0,
  now: number = Date.now(),
): BudgetStatus {
  const db = getDb();
  const nowIso = new Date(now).toISOString();
  const expiresAt = new Date(now + reservationTtlMs()).toISOString();
  db.exec('BEGIN IMMEDIATE');
  try {
    db.prepare('DELETE FROM budget_reservations WHERE expires_at <= ?').run(nowIso);
    const status = getBudgetStatus(now);
    const projectedRuns = status.usedRuns + status.reservedRuns + 1;
    const projectedTokens = status.usedTokens + status.reservedTokens + Math.max(0, Math.floor(estimatedTokens));
    const runsAllowed = status.maxRuns <= 0 || projectedRuns <= status.maxRuns;
    const tokensAllowed = status.maxTokens <= 0 || projectedTokens <= status.maxTokens;
    if (!runsAllowed || !tokensAllowed) {
      db.exec('ROLLBACK');
      return { ...status, allowed: false };
    }
    db.prepare(
      'INSERT OR REPLACE INTO budget_reservations (id, created_at, expires_at, estimated_tokens) VALUES (?, ?, ?, ?)',
    ).run(runId, nowIso, expiresAt, Math.max(0, Math.floor(estimatedTokens)));
    db.exec('COMMIT');
    return { ...getBudgetStatus(now), allowed: true };
  } catch (error) {
    try {
      db.exec('ROLLBACK');
    } catch {
      // transaction already rolled back
    }
    throw error;
  }
}

export function releaseReservation(runId: string): void {
  getDb().prepare('DELETE FROM budget_reservations WHERE id = ?').run(runId);
}

export function estimateBudgetTokens(inputChars: number, maxTokens: number, mode: Mode): number {
  const calls = mode === 'fuse' ? 4 : mode === 'hedge' ? 2 : mode === 'route' ? 3 : 1;
  return Math.ceil(Math.max(0, inputChars) / 4) + Math.max(0, maxTokens) * calls;
}

export function budgetDeniedMessage(status: BudgetStatus): string {
  const parts: string[] = [];
  if (status.maxRuns > 0) parts.push(`${status.usedRuns}/${status.maxRuns} 次运行`);
  if (status.maxTokens > 0) parts.push(`${status.usedTokens}/${status.maxTokens} tokens`);
  if (status.reservedRuns > 0 || status.reservedTokens > 0) {
    parts.push(`处理中 ${status.reservedRuns} 次/预留 ${status.reservedTokens} tokens`);
  }
  return `演示环境最近 ${status.windowHours} 小时预算已用完（${parts.join('，')}）。请联系维护者，或稍后调整限额后再试。`;
}
