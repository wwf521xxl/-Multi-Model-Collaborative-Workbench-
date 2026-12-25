import { config } from 'dotenv';
config({ path: '.env.local' });

import { getCaseById } from '../src/lib/cases';
import { getRun, saveJudgeScore } from '../src/lib/db';
import {
  getActiveEngines,
  getCandidateEnginesForAnswers,
  getJudgeEngine,
} from '../src/lib/engines';
import { applyJudgeAggregates } from '../src/lib/experiment-aggregation';
import { loadExperiments, saveExperiments } from '../src/lib/experiments';
import { JUDGE_POLICY_VERSION, judgeQuality } from '../src/lib/judge';

async function main() {
  const dataset = loadExperiments();
  if (!dataset) throw new Error('data/experiments.json not found; run pnpm eval first');

  const args = new Set(process.argv.slice(2));
  const missingOnly = args.has('--missing');
  const dryRun = args.has('--dry-run');
  const activeEngines = getActiveEngines();
  if (activeEngines.length === 0) throw new Error('No configured engines');

  let judged = 0;
  let skipped = 0;
  for (const record of dataset.raw) {
    if (record.scenario !== 'normal' || record.status !== 'success') continue;
    if (missingOnly && typeof record.judgeScore === 'number') {
      skipped += 1;
      continue;
    }
    const result = getRun(record.runId);
    if (!result?.finalText) {
      skipped += 1;
      continue;
    }
    const caseDef = getCaseById(record.caseId);
    if (!caseDef) {
      skipped += 1;
      continue;
    }
    const selection = getJudgeEngine(
      getCandidateEnginesForAnswers(result.engineAnswers, activeEngines),
      activeEngines,
    );
    if (!selection || selection.overlapsCandidates) {
      skipped += 1;
      continue;
    }
    if (dryRun) {
      console.log(
        `[rejudge] would judge ${record.runId} ${record.caseId}/${record.variant} with ${selection.engine.id}${selection.fallback ? ' (fallback)' : ''}`,
      );
      continue;
    }
    const judgeEngine = selection.engine;
    let judgedResult = null;
    for (let attempt = 0; attempt < 2; attempt += 1) {
      judgedResult = await judgeQuality({
        caseDef,
        input: result.input,
        finalText: result.finalText,
        engine: judgeEngine,
      });
      if (judgedResult) break;
      await new Promise((resolve) => setTimeout(resolve, 600));
    }
    if (!judgedResult) {
      console.log(`[rejudge] failed ${record.runId} ${record.caseId}/${record.variant}`);
      skipped += 1;
      continue;
    }
    record.judgeScore = judgedResult.score;
    record.judgeRationale = judgedResult.rationale;
    record.judgeEngineId = judgedResult.engineId;
    record.judgeModel = judgeEngine.model;
    record.judgeDimensions = judgedResult.dimensions;
    record.judgeFallback = selection.fallback;
    record.judgeConfiguredId = selection.configuredJudgeId;
    saveJudgeScore({
      runId: record.runId,
      judgeEngineId: judgedResult.engineId,
      judgeModel: judgeEngine.model,
      score: judgedResult.score,
      rationale: judgedResult.rationale,
      dimensions: judgedResult.dimensions,
      policyVersion: JUDGE_POLICY_VERSION,
      source: 'rejudge',
    });
    judged += 1;
    console.log(
      `[rejudge] ${record.caseId.padEnd(8)} ${(record.variant || 'unknown').padEnd(12)} ${record.runId} judge=${judgedResult.score} engine=${judgedResult.engineId}`,
    );
    await new Promise((resolve) => setTimeout(resolve, 300));
  }

  if (!dryRun) {
    applyJudgeAggregates(dataset);
    saveExperiments(dataset);
  }
  console.log(
    `[rejudge] complete: ${judged} judged, ${skipped} skipped${missingOnly ? ', missing-only' : ''}${dryRun ? ', dry-run' : ''}`,
  );
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
