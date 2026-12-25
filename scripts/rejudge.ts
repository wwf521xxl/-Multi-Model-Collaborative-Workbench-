import { config } from 'dotenv';
config({ path: '.env.local' });

import { getCaseById } from '../src/lib/cases';
import { getRun, saveJudgeScore } from '../src/lib/db';
import { getActiveEngines } from '../src/lib/engines';
import { loadExperiments, saveExperiments } from '../src/lib/experiments';
import { JUDGE_POLICY_VERSION, judgeQuality } from '../src/lib/judge';

async function main() {
  const dataset = loadExperiments();
  if (!dataset) throw new Error('data/experiments.json not found; run pnpm eval first');

  const activeEngines = getActiveEngines();
  const judgeId = process.env.JUDGE_ENGINE || 'pro';
  const judgeEngine =
    activeEngines.find((engine) => engine.id === judgeId) ||
    activeEngines.find((engine) => engine.id === 'pro') ||
    activeEngines[0];
  if (!judgeEngine) throw new Error('No configured judge engine');

  let judged = 0;
  let skipped = 0;
  for (const record of dataset.raw) {
    if (record.scenario !== 'normal' || record.status !== 'success') continue;
    const result = getRun(record.runId);
    if (!result?.finalText) {
      skipped += 1;
      continue;
    }
    const candidateIds = new Set(
      result.engineAnswers
        .filter((answer) => answer.role !== 'integrator')
        .map((answer) => answer.engineId),
    );
    if (candidateIds.has(judgeEngine.id)) {
      skipped += 1;
      continue;
    }
    const caseDef = getCaseById(record.caseId);
    if (!caseDef) {
      skipped += 1;
      continue;
    }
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
      `[rejudge] ${record.caseId.padEnd(8)} ${(record.variant || 'unknown').padEnd(12)} ${record.runId} judge=${judgedResult.score}`,
    );
    await new Promise((resolve) => setTimeout(resolve, 300));
  }

  for (const scenario of ['normal'] as const) {
    const records = dataset.raw.filter((record) => record.scenario === scenario);
    const scoreSummary = (rows: typeof records) => {
      const scores = rows
        .map((record) => record.judgeScore)
        .filter((score): score is number => typeof score === 'number');
      return {
        judgeScore: scores.length ? scores.reduce((sum, score) => sum + score, 0) / scores.length : null,
        judgeSamples: scores.length,
      };
    };
    for (const target of dataset[scenario].overall) {
      Object.assign(
        target,
        scoreSummary(records.filter((record) => record.variant === target.variant)),
      );
    }
    for (const item of dataset[scenario].byCase) {
      for (const target of item.rows) {
        Object.assign(
          target,
          scoreSummary(
            records.filter((record) => record.caseId === item.caseId && record.variant === target.variant),
          ),
        );
      }
    }
  }

  saveExperiments(dataset);
  console.log(`[rejudge] complete: ${judged} judged, ${skipped} skipped, judge=${judgeEngine.id}`);
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
