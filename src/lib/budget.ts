import { getDb } from './db';

const BUDGET_WINDOW_MS = 24 * 60 * 60 * 1000;
const DEFAULT_RUN_LIMIT = 300;
const DEFAULT_TOKEN_LIMIT = 1_000_000;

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

export function getBudgetStatus(now: number = Date.now()): BudgetStatus {
  const config = budgetConfig();
  const db = getDb();
  const since = new Date(now - config.windowMs).toISOString();
  const row = db
    .prepare('SELECT COUNT(*) AS runs, COALESCE(SUM(tokens), 0) AS tokens FROM runs WHERE created_at >= ?')
    .get(since) as { runs?: number; tokens?: number } | undefined;
  const usedRuns = Number(row?.runs || 0);
  const usedTokens = Number(row?.tokens || 0);
  const runsAllowed = config.maxRuns <= 0 || usedRuns < config.maxRuns;
  const tokensAllowed = config.maxTokens <= 0 || usedTokens < config.maxTokens;

  return {
    windowHours: Math.round(config.windowMs / (60 * 60 * 1000)),
    maxRuns: config.maxRuns,
    maxTokens: config.maxTokens,
    usedRuns,
    usedTokens,
    remainingRuns: config.maxRuns > 0 ? Math.max(0, config.maxRuns - usedRuns) : null,
    remainingTokens: config.maxTokens > 0 ? Math.max(0, config.maxTokens - usedTokens) : null,
    allowed: runsAllowed && tokensAllowed,
  };
}

export function budgetDeniedMessage(status: BudgetStatus): string {
  const parts: string[] = [];
  if (status.maxRuns > 0) parts.push(`${status.usedRuns}/${status.maxRuns} 次运行`);
  if (status.maxTokens > 0) parts.push(`${status.usedTokens}/${status.maxTokens} tokens`);
  return `演示环境最近 ${status.windowHours} 小时预算已用完（${parts.join('，')}）。请联系维护者，或稍后调整限额后再试。`;
}
