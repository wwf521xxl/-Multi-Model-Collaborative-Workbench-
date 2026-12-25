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
      winner TEXT,
      fallback INTEGER NOT NULL DEFAULT 0,
      compliance_hits INTEGER NOT NULL DEFAULT 0
    );

    CREATE INDEX IF NOT EXISTS idx_runs_created_at ON runs(created_at DESC);
    CREATE INDEX IF NOT EXISTS idx_runs_case_mode ON runs(case_id, mode);
    CREATE INDEX IF NOT EXISTS idx_runs_scenario_created_at ON runs(scenario, created_at DESC);
    CREATE INDEX IF NOT EXISTS idx_runs_status_created_at ON runs(status, created_at DESC);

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
      PRIMARY KEY (run_id, judge_engine_id, policy_version, source)
    );

    CREATE INDEX IF NOT EXISTS idx_judge_scores_created_at
      ON judge_scores(created_at DESC);
  `);
  migrateRunSignals(db);
  migrateJudgeScorePrimaryKey(db);
}

function runSignals(trace: unknown, compliance: unknown): { fallback: number; complianceHits: number } {
  const fallback =
    Array.isArray(trace) && trace.some((step) => (step as { type?: string })?.type === 'fallback')
      ? 1
      : 0;
  const parsed =
    compliance && typeof compliance === 'object'
      ? (compliance as {
          input?: { hits?: unknown[] };
          output?: { hits?: unknown[] } | null;
        })
      : {};
  const complianceHits =
    (Array.isArray(parsed.input?.hits) ? parsed.input.hits.length : 0) +
    (Array.isArray(parsed.output?.hits) ? parsed.output.hits.length : 0);
  return { fallback, complianceHits };
}

function migrateRunSignals(db: DatabaseSync): void {
  const columns = db.prepare('PRAGMA table_info(runs)').all() as Array<{ name?: string }>;
  const names = new Set(columns.map((column) => column.name));
  let added = false;
  if (!names.has('fallback')) {
    db.exec('ALTER TABLE runs ADD COLUMN fallback INTEGER NOT NULL DEFAULT 0');
    added = true;
  }
  if (!names.has('compliance_hits')) {
    db.exec('ALTER TABLE runs ADD COLUMN compliance_hits INTEGER NOT NULL DEFAULT 0');
    added = true;
  }
  if (!added) return;
  const rows = db
    .prepare('SELECT id, trace, compliance FROM runs')
    .all() as Array<{ id: string; trace?: string; compliance?: string }>;
  const update = db.prepare('UPDATE runs SET fallback = ?, compliance_hits = ? WHERE id = ?');
  db.exec('BEGIN IMMEDIATE');
  try {
    for (const row of rows) {
      let trace: unknown = [];
      let compliance: unknown = {};
      try {
        trace = JSON.parse(row.trace || '[]');
        compliance = JSON.parse(row.compliance || '{}');
      } catch {
        // Malformed legacy evidence still gets a deterministic zero.
      }
      const signals = runSignals(trace, compliance);
      update.run(signals.fallback, signals.complianceHits, row.id);
    }
    db.exec('COMMIT');
  } catch (error) {
    try {
      db.exec('ROLLBACK');
    } catch {
      // already rolled back
    }
    throw error;
  }
}

function migrateJudgeScorePrimaryKey(db: DatabaseSync): void {
  const columns = db.prepare('PRAGMA table_info(judge_scores)').all() as Array<{
    name?: string;
    pk?: number;
  }>;
  const source = columns.find((column) => column.name === 'source');
  if (!source || Number(source.pk || 0) > 0) return;
  db.exec('BEGIN IMMEDIATE');
  try {
    db.exec('DROP INDEX IF EXISTS idx_judge_scores_created_at');
    db.exec('ALTER TABLE judge_scores RENAME TO judge_scores_old');
    db.exec(`
      CREATE TABLE judge_scores (
        run_id TEXT NOT NULL,
        judge_engine_id TEXT NOT NULL,
        judge_model TEXT,
        score REAL NOT NULL,
        rationale TEXT,
        dimensions TEXT,
        policy_version TEXT NOT NULL,
        source TEXT NOT NULL,
        created_at TEXT NOT NULL,
        PRIMARY KEY (run_id, judge_engine_id, policy_version, source)
      );
    `);
    db.exec(`
      INSERT OR IGNORE INTO judge_scores
        (run_id, judge_engine_id, judge_model, score, rationale, dimensions, policy_version, source, created_at)
      SELECT run_id, judge_engine_id, judge_model, score, rationale, dimensions, policy_version, source, created_at
      FROM judge_scores_old;
    `);
    db.exec('DROP TABLE judge_scores_old');
    db.exec('CREATE INDEX IF NOT EXISTS idx_judge_scores_created_at ON judge_scores(created_at DESC)');
    db.exec('COMMIT');
  } catch (error) {
    try {
      db.exec('ROLLBACK');
    } catch {
      // already rolled back
    }
    throw error;
  }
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
  const signals = runSignals(run.trace, run.compliance);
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
    fallback: signals.fallback,
    compliance_hits: signals.complianceHits,
  };

  db.prepare(`
    INSERT OR REPLACE INTO runs (
      id, created_at, case_id, case_name, mode, scenario, engine_id, fault, status,
      input, raw_input_length, final_text, result, trace, metrics, compliance,
      engine_answers, evaluation, error, duration_ms, tokens, passed, score, winner,
      fallback, compliance_hits
    ) VALUES (
      ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?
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
    row.fallback,
    row.compliance_hits,
  );
}

export interface ListRunsOptions {
  limit?: number;
  offset?: number;
  caseId?: string;
  mode?: string;
  status?: string;
  scenario?: string;
  search?: string;
}

function buildRunWhere(options: ListRunsOptions): { where: string; params: Array<string | number> } {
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
  const search = options.search?.trim();
  if (search) {
    conditions.push(
      '(id LIKE ? OR case_id LIKE ? OR case_name LIKE ? OR winner LIKE ? OR input LIKE ?)',
    );
    const pattern = `%${search}%`;
    params.push(pattern, pattern, pattern, pattern, pattern);
  }
  return {
    where: conditions.length ? `WHERE ${conditions.join(' AND ')}` : '',
    params,
  };
}

export function countRuns(options: Omit<ListRunsOptions, 'limit' | 'offset'> = {}): number {
  const { where, params } = buildRunWhere(options);
  const row = getDb()
    .prepare(`SELECT COUNT(*) AS count FROM runs ${where}`)
    .get(...params) as { count?: number } | undefined;
  return Number(row?.count || 0);
}

export function listRuns(options: ListRunsOptions = {}): RunSummary[] {
  const db = getDb();
  const { where, params } = buildRunWhere(options);
  const limit = Math.min(Math.max(options.limit || 100, 1), 500);
  const offset = Math.max(options.offset || 0, 0);
  const rows = db
    .prepare(`
      SELECT id, created_at, case_id, case_name, mode, scenario, engine_id, fault, status,
             duration_ms, tokens, passed, score, winner, error, substr(input, 1, 140) AS input_preview
      FROM runs
      ${where}
      ORDER BY created_at DESC
      LIMIT ? OFFSET ?
    `)
    .all(...params, limit, offset) as Array<Record<string, unknown>>;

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
  const row = db
    .prepare(`
      SELECT
        COUNT(*) AS totalRuns,
        COALESCE(SUM(CASE WHEN status = 'success' THEN 1 ELSE 0 END), 0) AS successRuns,
        COALESCE(SUM(CASE WHEN status = 'blocked' THEN 1 ELSE 0 END), 0) AS blockedRuns,
        COALESCE(SUM(CASE WHEN status NOT IN ('success', 'blocked') THEN 1 ELSE 0 END), 0) AS failedRuns,
        COALESCE(SUM(CASE WHEN status = 'success' AND duration_ms > 0 THEN duration_ms ELSE 0 END), 0) AS latencySum,
        COALESCE(SUM(CASE WHEN status = 'success' AND duration_ms > 0 THEN 1 ELSE 0 END), 0) AS latencyCount,
        COALESCE(SUM(tokens), 0) AS totalTokens,
        COALESCE(SUM(fallback), 0) AS failoverRuns,
        COALESCE(SUM(CASE WHEN compliance_hits > 0 THEN 1 ELSE 0 END), 0) AS complianceRuns,
        COALESCE(SUM(compliance_hits), 0) AS complianceHits,
        MAX(created_at) AS lastRunAt
      FROM runs
    `)
    .get() as Record<string, unknown> | undefined;

  const totalRuns = Number(row?.totalRuns || 0);
  const successRuns = Number(row?.successRuns || 0);
  const latencyCount = Number(row?.latencyCount || 0);

  const feedbackRows = db
    .prepare('SELECT rating, COUNT(*) AS count FROM feedback GROUP BY rating')
    .all() as Array<{ rating?: string; count?: number }>;
  let feedbackUp = 0;
  let feedbackDown = 0;
  for (const feedbackRow of feedbackRows) {
    if (feedbackRow.rating === 'up') feedbackUp = Number(feedbackRow.count || 0);
    if (feedbackRow.rating === 'down') feedbackDown = Number(feedbackRow.count || 0);
  }

  return {
    totalRuns,
    successRuns,
    failedRuns: Number(row?.failedRuns || 0),
    blockedRuns: Number(row?.blockedRuns || 0),
    successRate: totalRuns ? successRuns / totalRuns : 0,
    avgLatencyMs: latencyCount
      ? Math.round(Number(row?.latencySum || 0) / latencyCount)
      : 0,
    totalTokens: Number(row?.totalTokens || 0),
    failoverRuns: Number(row?.failoverRuns || 0),
    complianceRuns: Number(row?.complianceRuns || 0),
    complianceHits: Number(row?.complianceHits || 0),
    lastRunAt: row?.lastRunAt ? String(row.lastRunAt) : null,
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
