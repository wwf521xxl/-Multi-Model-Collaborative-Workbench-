import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { config } from 'dotenv';

config({ path: '.env.local' });

import { countRuntimeRows } from '../src/lib/db';
import { getActiveEngines, getJudgeRuntimeStatus } from '../src/lib/engines';
import { JUDGE_POLICY_VERSION } from '../src/lib/judge';
import { loadExperiments } from '../src/lib/experiments';

function sha256(relativePath: string): string | null {
  const file = path.resolve(process.cwd(), relativePath);
  if (!fs.existsSync(file)) return null;
  return crypto.createHash('sha256').update(fs.readFileSync(file)).digest('hex');
}

function git(args: string[]): string {
  return execFileSync('git', args, { encoding: 'utf8' }).trim();
}

function readJson(relativePath: string): unknown {
  const file = path.resolve(process.cwd(), relativePath);
  if (!fs.existsSync(file)) return null;
  try {
    return JSON.parse(fs.readFileSync(file, 'utf8')) as unknown;
  } catch {
    return null;
  }
}

function main(): void {
  const dataset = loadExperiments();
  const activeEngines = getActiveEngines();
  const judge = getJudgeRuntimeStatus(activeEngines);
  const packageJson = readJson('package.json') as { version?: string } | null;
  const nextPackage = readJson('node_modules/next/package.json') as { version?: string } | null;
  const runtimeRows = countRuntimeRows();
  const consistency = {
    a11y:
      sha256('artifacts/a11y-report.json') !== null &&
      sha256('artifacts/a11y-report.json') === sha256('data/a11y-report.json'),
    manualA11y:
      sha256('artifacts/manual-a11y-report.json') !== null &&
      sha256('artifacts/manual-a11y-report.json') === sha256('data/manual-a11y-report.json'),
  };
  const status = git(['status', '--porcelain']);
  const judgeCoverage = dataset
    ? dataset.normal.overall.map((row) => ({
        variant: row.variant,
        label: row.label,
        judgeSamples: row.judgeSamples,
        judgeScore: row.judgeScore,
      }))
    : [];
  const judgeEngines = dataset
    ? Object.entries(
        dataset.raw
          .filter((record) => record.scenario === 'normal' && typeof record.judgeScore === 'number')
          .reduce<Record<string, number>>((acc, record) => {
            const key = record.judgeEngineId || 'unknown';
            acc[key] = (acc[key] || 0) + 1;
            return acc;
          }, {}),
      ).map(([id, samples]) => ({ id, samples }))
    : [];
  const manifest = {
    generatedAt: new Date().toISOString(),
    codeCommit: git(['rev-parse', 'HEAD']),
    datasetCommit: git(['log', '-1', '--format=%H', '--', 'data/experiments.json']),
    dirtyWorktree: status.length > 0,
    node: process.version,
    projectVersion: packageJson?.version || null,
    next: nextPackage?.version || null,
    judgePolicyVersion: JUDGE_POLICY_VERSION,
    engines: activeEngines.map((engine) => ({
      id: engine.id,
      vendor: engine.vendor,
      model: engine.model,
    })),
    judge,
    judgeCoverage,
    judgeEngines,
    dataset: dataset
      ? {
          generatedAt: dataset.generatedAt,
          records: dataset.raw.length,
          sampleSizes: dataset.sampleSizes,
          sha256: sha256('data/experiments.json'),
        }
      : null,
    evidence: {
      experiments: sha256('data/experiments.json'),
      crossVendorSmoke: sha256('data/cross-vendor-smoke.json'),
      realFaultSmoke: sha256('data/real-fault-smoke.json'),
      a11y: sha256('artifacts/a11y-report.json'),
      manualA11y: sha256('artifacts/manual-a11y-report.json'),
      a11yRuntime: sha256('data/a11y-report.json'),
      manualA11yRuntime: sha256('data/manual-a11y-report.json'),
    },
    runtime: {
      runs: runtimeRows.runs,
      feedback: runtimeRows.feedback,
      judgeScores: runtimeRows.judgeScores,
    },
    consistency,
  };

  const serialized = `${JSON.stringify(manifest, null, 2)}\n`;
  for (const target of ['artifacts/EVIDENCE_MANIFEST.json', 'data/EVIDENCE_MANIFEST.json']) {
    const file = path.resolve(process.cwd(), target);
    fs.mkdirSync(path.dirname(file), { recursive: true });
    fs.writeFileSync(file, serialized);
    console.log(`[evidence] wrote ${file}`);
  }
  console.log(
    `[evidence] codeCommit=${manifest.codeCommit.slice(0, 12)} dataset=${manifest.dataset?.sha256?.slice(0, 12) || '—'} dirty=${manifest.dirtyWorktree}`,
  );
  if (manifest.codeCommit && !consistency.a11y) {
    console.warn('[evidence] warning: artifacts/a11y-report.json and data/a11y-report.json differ');
  }
  if (manifest.codeCommit && !consistency.manualA11y) {
    console.warn(
      '[evidence] warning: artifacts/manual-a11y-report.json and data/manual-a11y-report.json differ',
    );
  }
}

main();
