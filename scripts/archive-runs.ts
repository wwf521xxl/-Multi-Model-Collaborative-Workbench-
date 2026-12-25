import fs from 'node:fs';
import path from 'node:path';
import { closeDb, getDb } from '../src/lib/db';

const args = process.argv.slice(2);
const flag = (name: string) => args.find((arg) => arg.startsWith(`--${name}=`))?.split('=')[1];
const has = (name: string) => args.includes(`--${name}`);
const apply = has('apply');
const keepRaw = flag('keep');
const keep = keepRaw ? Math.max(0, Math.floor(Number(keepRaw))) : null;
const daysRaw = flag('older-than-days');
const days = daysRaw ? Number(daysRaw) : keep === null ? 30 : 0;
if (!Number.isFinite(days) || days < 0) throw new Error('--older-than-days must be a non-negative number');
if (keep !== null && !Number.isFinite(keep)) throw new Error('--keep must be a number');
const outDir = path.resolve(process.cwd(), flag('out-dir') || 'data/archive');

type Row = Record<string, unknown> & { id: string; created_at: string };
const db = getDb();
const all = db.prepare('SELECT * FROM runs ORDER BY created_at DESC').all() as Row[];
const newestIds = new Set((keep === null ? [] : all.slice(0, keep)).map((row) => row.id));
const cutoff = days > 0 ? new Date(Date.now() - days * 24 * 60 * 60 * 1000).toISOString() : null;
const targets = all.filter((row) => {
  const oldEnough = cutoff !== null && String(row.created_at) < cutoff;
  const beyondKeep = keep !== null && !newestIds.has(row.id);
  return oldEnough || beyondKeep;
});

if (targets.length === 0) {
  console.log('[archive] nothing to archive');
  closeDb();
  process.exit(0);
}

const ids = targets.map((row) => row.id);
const placeholders = ids.map(() => '?').join(',');
const judgeScores = db
  .prepare(`SELECT * FROM judge_scores WHERE run_id IN (${placeholders})`)
  .all(...ids) as Row[];
const feedback = db
  .prepare(`SELECT * FROM feedback WHERE run_id IN (${placeholders})`)
  .all(...ids) as Row[];
const payload = {
  archivedAt: new Date().toISOString(),
  criteria: {
    olderThanDays: days > 0 ? days : null,
    keep: keep,
    cutoff,
  },
  runs: targets,
  judgeScores,
  feedback,
};

console.log(
  `[archive] ${apply ? 'apply' : 'dry-run'}: ${targets.length} runs, ${judgeScores.length} judge scores, ${feedback.length} feedback rows`,
);
if (!apply) {
  console.log('[archive] add --apply to write the archive and delete these rows from SQLite');
  closeDb();
  process.exit(0);
}

fs.mkdirSync(outDir, { recursive: true });
const stamp = new Date().toISOString().replace(/[-:.TZ]/g, '').slice(0, 14);
const outFile = path.join(outDir, `runs-archive-${stamp}.json`);
fs.writeFileSync(outFile, `${JSON.stringify(payload, null, 2)}\n`);

const dbTransaction = getDb();
dbTransaction.exec('BEGIN IMMEDIATE');
try {
  const deleteRuns = dbTransaction.prepare('DELETE FROM runs WHERE id = ?');
  const deleteJudge = dbTransaction.prepare('DELETE FROM judge_scores WHERE run_id = ?');
  const deleteFeedback = dbTransaction.prepare('DELETE FROM feedback WHERE run_id = ?');
  for (const id of ids) {
    deleteRuns.run(id);
    deleteJudge.run(id);
    deleteFeedback.run(id);
  }
  dbTransaction.exec('COMMIT');
} catch (error) {
  try {
    dbTransaction.exec('ROLLBACK');
  } catch {
    // already rolled back
  }
  throw error;
}

console.log(`[archive] wrote ${outFile}`);
closeDb();
