import { mkdirSync } from 'node:fs';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import type { RunResult, RunSummary, WorkbenchStats } from './types';

const globalStore = globalThis as unknown as {
  __workbenchDb?: DatabaseSync;
};

function resolveDatabasePath(): string {
  const configured = process.env.DATABASE_PATH || './data/workbench.sqlite';
  if (configured === ':memory:') return configured;
  return path.isAbsolute(configured)
    ? configured
    : path.resolve(/*turbopackIgnore: true*/ process.cwd(), configured);
}

function initialize(db: DatabaseSync): void {
  db.exec(`
    PRAGMA journal_mode = WAL;
    PRAGMA busy_timeout = 5000;

    CREATE TABLE IF NOT EXISTS runs (
      id TEXT PRIMARY KEY,
      created_at TEXT NOT NULL,
      case_id TEXT NOT NULL,
      case_name TEXT NOT NULL,
      mode TEXT NOT NULL,
      scenario TEXT,
      engine_id TEXT,
      fault TEXT,
      status TEXT NOT NULL,
      input TEXT NOT NULL,
      raw_input_length INTEGER,
      final_text TEXT,
      result TEXT,
      trace TEXT,
      metrics TEXT,
      compliance TEXT,
      engine_answers TEXT,
      evaluation TEXT,
      error TEXT,
      duration_ms INTEGER,
      tokens INTEGER,
      passed INTEGER,
      score INTEGER,
      winner TEXT
    );

    CREATE INDEX IF NOT EXISTS idx_runs_created_at ON runs(created_at DESC);
    CREATE INDEX IF NOT EXISTS idx_runs_case_mode ON runs(case_id, mode);

    CREATE TABLE IF NOT EXISTS feedback (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      run_id TEXT NOT NULL,
      created_at TEXT NOT NULL,
      rating TEXT NOT NULL,
      comment TEXT
    );

    CREATE TABLE IF NOT EXISTS budget_reservations (
      id TEXT PRIMARY KEY,
      created_at TEXT NOT NULL,
      expires_at TEXT NOT NULL,
      estimated_tokens INTEGER NOT NULL DEFAULT 0
    );

    CREATE INDEX IF NOT EXISTS idx_budget_reservations_expires
      ON budget_reservations(expires_at);

    CREATE TABLE IF NOT EXISTS judge_scores (
      run_id TEXT NOT NULL,
      judge_engine_id TEXT NOT NULL,
      judge_model TEXT,
      score REAL NOT NULL,
      rationale TEXT,
      dimensions TEXT,
      policy_version TEXT NOT NULL,
      source TEXT NOT NULL,
      created_at TEXT NOT NULL,
      PRIMARY KEY (run_id, judge_engine_id, policy_version)
    );

    CREATE INDEX IF NOT EXISTS idx_judge_scores_created_at
      ON judge_scores(created_at DESC);
  `);
}

export function getDb(): DatabaseSync {
  if (!globalStore.__workbenchDb) {
    const dbPath = resolveDatabasePath();
    if (dbPath !== ':memory:') {
      mkdirSync(path.dirname(dbPath), { recursive: true });
    }
    const db = new DatabaseSync(dbPath);
    initialize(db);
    globalStore.__workbenchDb = db;
  }
  return globalStore.__workbenchDb;
}

export function closeDb(): void {
  if (globalStore.__workbenchDb) {
    globalStore.__workbenchDb.close();
    globalStore.__workbenchDb = undefined;
  }
}

function boolOrNull(value: unknown): boolean | null {
  if (value === null || value === undefined) return null;
  return Boolean(value);
}

function numberOrNull(value: unknown): number | null {
  if (value === null || value === undefined) return null;
  return Number(value);
}

export function saveRun(run: RunResult, scenario?: string): void {
  const db = getDb();
  const evaluation = run.evaluation;
  const row = {
    id: run.runId,
    created_at: run.createdAt,
    case_id: run.caseId,
    case_name: run.caseName,
    mode: run.mode,
    scenario: scenario || null,
    engine_id: run.engineId || null,
    fault: run.fault ? JSON.stringify(run.fault) : null,
    status: run.status,
    input: run.input,
    raw_input_length: run.rawInputLength,
    final_text: run.finalText,
    result: JSON.stringify(run),
    trace: JSON.stringify(run.trace),
    metrics: JSON.stringify(run.metrics),
    compliance: JSON.stringify(run.compliance),
    engine_answers: JSON.stringify(run.engineAnswers),
    evaluation: evaluation ? JSON.stringify(evaluation) : null,
    error: run.error ? JSON.stringify(run.error) : null,
    duration_ms: run.metrics.totalMs,
    tokens: run.metrics.totalTokens,
    passed: evaluation ? (evaluation.passed ? 1 : 0) : null,
    score: evaluation ? evaluation.score : null,
    winner: run.winner || null,
  };

  db.prepare(`
    INSERT OR REPLACE INTO runs (
      id, created_at, case_id, case_name, mode, scenario, engine_id, fault, status,
      input, raw_input_length, final_text, result, trace, metrics, compliance,
      engine_answers, evaluation, error, duration_ms, tokens, passed, score, winner
    ) VALUES (
      ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?
    )
  `).run(
    row.id,
    row.created_at,
    row.case_id,
    row.case_name,
    row.mode,
    row.scenario,
    row.engine_id,
    row.fault,
    row.status,
    row.input,
    row.raw_input_length,
    row.final_text,
    row.result,
    row.trace,
    row.metrics,
    row.compliance,
    row.engine_answers,
    row.evaluation,
    row.error,
    row.duration_ms,
    row.tokens,
    row.passed,
    row.score,
    row.winner,
  );
}

export interface ListRunsOptions {
  limit?: number;
  caseId?: string;
  mode?: string;
  status?: string;
  scenario?: string;
}

export function listRuns(options: ListRunsOptions = {}): RunSummary[] {
  const db = getDb();
  const conditions: string[] = [];
  const params: Array<string | number> = [];
  if (options.caseId) {
    conditions.push('case_id = ?');
    params.push(options.caseId);
  }
  if (options.mode) {
    conditions.push('mode = ?');
    params.push(options.mode);
  }
  if (options.status) {
    conditions.push('status = ?');
    params.push(options.status);
  }
  if (options.scenario) {
    conditions.push('scenario = ?');
    params.push(options.scenario);
  }
  const limit = Math.min(Math.max(options.limit || 100, 1), 500);
  const where = conditions.length ? `WHERE ${conditions.join(' AND ')}` : '';
  const rows = db
    .prepare(`
      SELECT id, created_at, case_id, case_name, mode, scenario, engine_id, fault, status,
             duration_ms, tokens, passed, score, winner, error, substr(input, 1, 140) AS input_preview
      FROM runs
      ${where}
      ORDER BY created_at DESC
      LIMIT ?
    `)
    .all(...params, limit) as Array<Record<string, unknown>>;

  return rows.map((row) => ({
    id: String(row.id),
    createdAt: String(row.created_at),
    caseId: String(row.case_id),
    caseName: String(row.case_name),
    mode: String(row.mode) as RunSummary['mode'],
    scenario: row.scenario ? String(row.scenario) : null,
    engineId: row.engine_id ? String(row.engine_id) : null,
    fault: row.fault ? String(row.fault) : null,
    status: String(row.status),
    durationMs: numberOrNull(row.duration_ms),
    tokens: numberOrNull(row.tokens),
    passed: boolOrNull(row.passed),
    score: numberOrNull(row.score),
    winner: row.winner ? String(row.winner) : null,
    error: row.error ? String(row.error) : null,
    inputPreview: row.input_preview ? String(row.input_preview) : undefined,
  }));
}

export function getRun(id: string): RunResult | null {
  const db = getDb();
  const row = db.prepare('SELECT result FROM runs WHERE id = ?').get(id) as
    | { result?: string }
    | undefined;
  if (!row?.result) return null;
  try {
    return JSON.parse(row.result) as RunResult;
  } catch {
    return null;
  }
}

export function getStats(): WorkbenchStats {
  const db = getDb();
  const rows = db
    .prepare('SELECT status, duration_ms, tokens, trace, compliance, created_at FROM runs')
    .all() as Array<Record<string, unknown>>;
  let successRuns = 0;
  let failedRuns = 0;
  let blockedRuns = 0;
  let latencySum = 0;
  let latencyCount = 0;
  let totalTokens = 0;
  let failoverRuns = 0;
  let complianceRuns = 0;
  let complianceHits = 0;
  let lastRunAt: string | null = null;

  for (const row of rows) {
    const status = String(row.status);
    if (status === 'success') {
      successRuns += 1;
      const duration = Number(row.duration_ms || 0);
      if (duration > 0) {
        latencySum += duration;
        latencyCount += 1;
      }
    } else if (status === 'blocked') {
      blockedRuns += 1;
    } else {
      failedRuns += 1;
    }
    totalTokens += Number(row.tokens || 0);
    const createdAt = String(row.created_at);
    if (!lastRunAt || createdAt > lastRunAt) lastRunAt = createdAt;

    try {
      const trace = JSON.parse(String(row.trace || '[]')) as Array<{ type?: string }>;
      if (trace.some((step) => step.type === 'fallback')) failoverRuns += 1;
    } catch {
      // ignore malformed trace
    }
    try {
      const compliance = JSON.parse(String(row.compliance || '{}')) as {
        input?: { hits?: unknown[] };
        output?: { hits?: unknown[] } | null;
      };
      const hits = (compliance.input?.hits?.length || 0) + (compliance.output?.hits?.length || 0);
      if (hits > 0) {
        complianceRuns += 1;
        complianceHits += hits;
      }
    } catch {
      // ignore malformed compliance
    }
  }

  const feedbackRows = db
    .prepare('SELECT rating, COUNT(*) AS count FROM feedback GROUP BY rating')
    .all() as Array<{ rating?: string; count?: number }>;
  let feedbackUp = 0;
  let feedbackDown = 0;
  for (const row of feedbackRows) {
    if (row.rating === 'up') feedbackUp = Number(row.count || 0);
    if (row.rating === 'down') feedbackDown = Number(row.count || 0);
  }

  return {
    totalRuns: rows.length,
    successRuns,
    failedRuns,
    blockedRuns,
    successRate: rows.length ? successRuns / rows.length : 0,
    avgLatencyMs: latencyCount ? Math.round(latencySum / latencyCount) : 0,
    totalTokens,
    failoverRuns,
    complianceRuns,
    complianceHits,
    lastRunAt,
    feedbackUp,
    feedbackDown,
  };
}

export interface JudgeScoreRecord {
  runId: string;
  judgeEngineId: string;
  judgeModel?: string;
  score: number;
  rationale?: string;
  dimensions?: Record<string, number>;
  policyVersion: string;
  source: 'eval' | 'rejudge';
  createdAt?: string;
}

export function saveJudgeScore(record: JudgeScoreRecord): void {
  getDb()
    .prepare(
      `INSERT OR REPLACE INTO judge_scores
        (run_id, judge_engine_id, judge_model, score, rationale, dimensions, policy_version, source, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    )
    .run(
      record.runId,
      record.judgeEngineId,
      record.judgeModel || null,
      record.score,
      record.rationale || null,
      record.dimensions ? JSON.stringify(record.dimensions) : null,
      record.policyVersion,
      record.source,
      record.createdAt || new Date().toISOString(),
    );
}

export function saveFeedback(runId: string, rating: 'up' | 'down', comment?: string): void {
  const db = getDb();
  db.prepare('INSERT INTO feedback (run_id, created_at, rating, comment) VALUES (?, ?, ?, ?)').run(
    runId,
    new Date().toISOString(),
    rating,
    comment || null,
  );
}

export function countRuntimeRows(): { runs: number; feedback: number; judgeScores: number } {
  const db = getDb();
  const runs = db.prepare('SELECT COUNT(*) AS count FROM runs').get() as { count?: number } | undefined;
  const feedback = db.prepare('SELECT COUNT(*) AS count FROM feedback').get() as
    | { count?: number }
    | undefined;
  const judgeScores = db.prepare('SELECT COUNT(*) AS count FROM judge_scores').get() as
    | { count?: number }
    | undefined;
  return {
    runs: Number(runs?.count || 0),
    feedback: Number(feedback?.count || 0),
    judgeScores: Number(judgeScores?.count || 0),
  };
}
