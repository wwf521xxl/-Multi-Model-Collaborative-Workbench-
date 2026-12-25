import { config } from 'dotenv';
config({ path: '.env.local' });

import { BUSINESS_CASES, getCaseById } from '../lib/cases';
import { resetCircuit } from '../lib/circuit';
import { saveJudgeScore, saveRun } from '../lib/db';
import { getActiveEngines } from '../lib/engines';
import { saveExperiments } from '../lib/experiments';
import { JUDGE_POLICY_VERSION, judgeQuality } from '../lib/judge';
import { runOrchestration } from '../lib/orchestrator';
import type {
  BusinessCase,
  ComplianceSample,
  EvalRecord,
  ExperimentAggregate,
  ExperimentDataset,
  ExperimentVariantMeta,
  FaultType,
  Mode,
  RunResult,
  Scenario,
} from '../lib/types';

// Top 4 evidence hardening: expand samples and add the single-Flash baseline.
const SAMPLE_SIZES = { normal: 5, fault: 3, tail: 3, compliance: 2 };

const VARIANTS: ExperimentVariantMeta[] = [
  { id: 'single_pro', label: '单模型 Pro', color: 'var(--chart-pro)' },
  { id: 'single_flash', label: '单模型 Flash', color: 'var(--chart-flash)' },
  { id: 'route', label: '自动路由', color: 'var(--chart-route)' },
  { id: 'hedge', label: '竞速并行', color: 'var(--chart-hedge)' },
  { id: 'fuse', label: '融合评审', color: 'var(--chart-fuse)' },
];

interface RunConfig {
  variant: string;
  mode: Mode;
  engineId?: string;
  fault?: { type: FaultType; engineId?: string };
  scenario: Scenario;
  allowHarnessRetry: boolean;
  judge: boolean;
}

const NORMAL_CONFIGS: RunConfig[] = [
  { variant: 'single_pro', mode: 'single', engineId: 'pro', scenario: 'normal', allowHarnessRetry: true, judge: true },
  { variant: 'single_flash', mode: 'single', engineId: 'flash', scenario: 'normal', allowHarnessRetry: true, judge: true },
  { variant: 'route', mode: 'route', scenario: 'normal', allowHarnessRetry: true, judge: true },
  { variant: 'hedge', mode: 'hedge', scenario: 'normal', allowHarnessRetry: true, judge: true },
  { variant: 'fuse', mode: 'fuse', scenario: 'normal', allowHarnessRetry: true, judge: true },
];

const FAULT_CONFIGS: RunConfig[] = [
  {
    variant: 'single_pro',
    mode: 'single',
    engineId: 'pro',
    fault: { type: 'timeout', engineId: 'pro' },
    scenario: 'fault',
    allowHarnessRetry: false,
    judge: false,
  },
  {
    variant: 'single_flash',
    mode: 'single',
    engineId: 'flash',
    fault: { type: 'timeout', engineId: 'flash' },
    scenario: 'fault',
    allowHarnessRetry: false,
    judge: false,
  },
  {
    variant: 'route',
    mode: 'route',
    fault: { type: 'timeout' },
    scenario: 'fault',
    allowHarnessRetry: false,
    judge: false,
  },
  {
    variant: 'hedge',
    mode: 'hedge',
    fault: { type: 'timeout', engineId: 'flash' },
    scenario: 'fault',
    allowHarnessRetry: false,
    judge: false,
  },
  {
    variant: 'fuse',
    mode: 'fuse',
    fault: { type: 'timeout', engineId: 'flash' },
    scenario: 'fault',
    allowHarnessRetry: false,
    judge: false,
  },
];

const TAIL_CONFIGS: RunConfig[] = [
  {
    variant: 'single_pro',
    mode: 'single',
    engineId: 'pro',
    fault: { type: 'slow', engineId: 'pro' },
    scenario: 'tail',
    allowHarnessRetry: true,
    judge: false,
  },
  {
    variant: 'single_flash',
    mode: 'single',
    engineId: 'flash',
    fault: { type: 'slow', engineId: 'flash' },
    scenario: 'tail',
    allowHarnessRetry: true,
    judge: false,
  },
  {
    variant: 'hedge',
    mode: 'hedge',
    fault: { type: 'slow', engineId: 'pro' },
    scenario: 'tail',
    allowHarnessRetry: true,
    judge: false,
  },
];

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function isNetworkFailure(result: RunResult): boolean {
  if (result.status !== 'failed') return false;
  const text = [
    result.error?.code || '',
    result.error?.message || '',
    ...result.engineAnswers.map((answer) => answer.error || ''),
  ].join(' ');
  return /NETWORK_ERROR|TIMEOUT|UPSTREAM_\d+|RATE_LIMITED/i.test(text);
}

function toRecord(
  result: RunResult,
  caseDef: BusinessCase,
  variant: string,
  scenario: Scenario,
): EvalRecord {
  return {
    runId: result.runId,
    caseId: caseDef.id,
    caseName: caseDef.name,
    variant,
    mode: result.mode,
    engineId: result.engineId,
    scenario,
    fault: result.fault
      ? { type: result.fault.type, engineId: result.fault.engineId }
      : undefined,
    status: result.status,
    passed: result.evaluation?.passed ?? false,
    score: result.evaluation?.score ?? 0,
    latencyMs: result.metrics.totalMs,
    firstAnswerMs: result.metrics.firstAnswerMs,
    totalTokens: result.metrics.totalTokens,
    promptTokens: result.metrics.promptTokens,
    completionTokens: result.metrics.completionTokens,
    createdAt: result.createdAt,
    winner: result.winner,
    error: result.error?.message,
  };
}

async function judgeOne(
  result: RunResult,
  caseDef: BusinessCase,
  judgeEngine: ReturnType<typeof getActiveEngines>[number] | undefined,
) {
  if (!judgeEngine || result.status !== 'success' || !result.finalText) return null;
  for (let attempt = 0; attempt < 2; attempt += 1) {
    const judged = await judgeQuality({
      caseDef,
      input: result.input,
      finalText: result.finalText,
      engine: judgeEngine,
    });
    if (judged) return judged;
    await sleep(600);
  }
  return null;
}

async function executeRun(
  caseDef: BusinessCase,
  runConfig: RunConfig,
  runIndex: number,
  judgeEngine: ReturnType<typeof getActiveEngines>[number] | undefined,
): Promise<EvalRecord> {
  const maxAttempts = runConfig.allowHarnessRetry ? 3 : 1;
  let result: RunResult | null = null;

  for (let attempt = 1; attempt <= maxAttempts; attempt += 1) {
    resetCircuit();
    result = await runOrchestration({
      caseDef,
      input: caseDef.defaultInput,
      mode: runConfig.mode,
      engineId: runConfig.engineId,
      fault: runConfig.fault,
    });
    const shouldRetry =
      runConfig.allowHarnessRetry && attempt < maxAttempts && isNetworkFailure(result);
    if (!shouldRetry) break;
    console.log(
      `  [harness-retry] ${caseDef.id}/${runConfig.variant} attempt ${attempt} network failure, retrying`,
    );
    await sleep(700 * attempt);
  }

  if (!result) throw new Error(`No result for ${caseDef.id}/${runConfig.variant}`);
  saveRun(result, runConfig.scenario);
  const record = toRecord(result, caseDef, runConfig.variant, runConfig.scenario);

  const judgeIsCandidate = result.engineAnswers.some(
    (answer) => answer.role !== 'integrator' && answer.engineId === judgeEngine?.id,
  );
  if (runConfig.judge && judgeEngine && !judgeIsCandidate) {
    const judged = await judgeOne(result, caseDef, judgeEngine);
    if (judged) {
      record.judgeScore = judged.score;
      record.judgeRationale = judged.rationale;
      record.judgeEngineId = judged.engineId;
      record.judgeModel = judgeEngine?.model;
      record.judgeDimensions = judged.dimensions;
      saveJudgeScore({
        runId: result.runId,
        judgeEngineId: judged.engineId,
        judgeModel: judgeEngine?.model,
        score: judged.score,
        rationale: judged.rationale,
        dimensions: judged.dimensions,
        policyVersion: JUDGE_POLICY_VERSION,
        source: 'eval',
      });
    }
  }
  return record;
}

function median(values: number[]): number {
  if (values.length === 0) return 0;
  const sorted = [...values].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  if (sorted.length % 2 === 0) return (sorted[mid - 1] + sorted[mid]) / 2;
  return sorted[mid];
}

function percentile95(values: number[]): number {
  if (values.length === 0) return 0;
  const sorted = [...values].sort((a, b) => a - b);
  const index = Math.min(sorted.length - 1, Math.ceil(0.95 * sorted.length) - 1);
  return sorted[Math.max(0, index)];
}

function aggregate(records: EvalRecord[], variant: ExperimentVariantMeta): ExperimentAggregate {
  const rows = records.filter((record) => record.variant === variant.id);
  const latencies = rows.map((record) => record.latencyMs);
  const firstAnswers = rows
    .map((record) => record.firstAnswerMs)
    .filter((value): value is number => typeof value === 'number');
  const judgeRows = rows.filter((record) => typeof record.judgeScore === 'number');
  const passedRuns = rows.filter((record) => record.passed).length;
  return {
    variant: variant.id,
    label: variant.label,
    runs: rows.length,
    passedRuns,
    completionRate: rows.length ? passedRuns / rows.length : 0,
    meanScore: rows.length ? rows.reduce((sum, record) => sum + record.score, 0) / rows.length : 0,
    meanLatencyMs: rows.length ? latencies.reduce((sum, value) => sum + value, 0) / rows.length : 0,
    p50LatencyMs: median(latencies),
    p95LatencyMs: percentile95(latencies),
    meanFirstAnswerMs: firstAnswers.length
      ? firstAnswers.reduce((sum, value) => sum + value, 0) / firstAnswers.length
      : null,
    meanTokens: rows.length ? rows.reduce((sum, record) => sum + record.totalTokens, 0) / rows.length : 0,
    judgeScore: judgeRows.length
      ? judgeRows.reduce((sum, record) => sum + (record.judgeScore || 0), 0) / judgeRows.length
      : null,
    judgeSamples: judgeRows.length,
  };
}

function buildScenario(records: EvalRecord[]) {
  const activeVariants = VARIANTS.filter((variant) =>
    records.some((record) => record.variant === variant.id),
  );
  return {
    overall: activeVariants.map((variant) => aggregate(records, variant)),
    byCase: BUSINESS_CASES.map((caseDef) => ({
      caseId: caseDef.id,
      caseName: caseDef.name,
      rows: activeVariants.map((variant) =>
        aggregate(
          records.filter((record) => record.caseId === caseDef.id),
          variant,
        ),
      ),
    })),
  };
}

function buildCompliance(samples: ComplianceSample[]) {
  return {
    runs: samples.length,
    inputHitRuns: samples.filter((sample) => sample.inputHits > 0).length,
    inputHits: samples.reduce((sum, sample) => sum + sample.inputHits, 0),
    outputRewriteRuns: samples.filter((sample) => sample.outputHits > 0).length,
    outputHits: samples.reduce((sum, sample) => sum + sample.outputHits, 0),
    samples,
  };
}

async function main() {
  const activeEngines = getActiveEngines();
  if (activeEngines.length === 0) {
    throw new Error('No configured engines. Set DEEPSEEK_API_KEY in .env.local first.');
  }
  const configuredJudgeId = process.env.JUDGE_ENGINE || 'pro';
  const judgeEngine =
    activeEngines.find((engine) => engine.id === configuredJudgeId) ||
    activeEngines.find((engine) => engine.id === 'pro') ||
    activeEngines[0];
  const normalRecords: EvalRecord[] = [];
  const faultRecords: EvalRecord[] = [];
  const tailRecords: EvalRecord[] = [];
  const complianceRecords: EvalRecord[] = [];
  const complianceSamples: ComplianceSample[] = [];

  function buildDataset(): ExperimentDataset {
    const faultSwitch =
      faultRecords.find((record) => record.variant === 'route' && record.passed) ||
      faultRecords.find(
        (record) => (record.variant === 'hedge' || record.variant === 'fuse') && record.passed,
      );
    const singleFault = faultRecords.find(
      (record) => record.variant === 'single_pro' && !record.passed,
    );
    const tailSingle = tailRecords.find((record) => record.variant === 'single_pro');
    const tailHedge = tailRecords.find((record) => record.variant === 'hedge');
    return {
      generatedAt: new Date().toISOString(),
      engines: activeEngines.map((engine) => ({
        id: engine.id,
        name: engine.name,
        model: engine.model,
        vendor: engine.vendor,
      })),
      variants: VARIANTS,
      sampleSizes: SAMPLE_SIZES,
      normal: buildScenario(normalRecords),
      fault: buildScenario(faultRecords),
      tail: buildScenario(tailRecords),
      compliance: buildCompliance(complianceSamples),
      evidence: {
        faultSwitchRunId: faultSwitch?.runId,
        singleFaultRunId: singleFault?.runId,
        complianceRunId: complianceSamples[0]?.runId,
        tailHedgeRunId: tailHedge?.runId,
        tailSingleRunId: tailSingle?.runId,
      },
      raw: [...normalRecords, ...faultRecords, ...tailRecords, ...complianceRecords],
    };
  }

  const scenarios = (process.env.EVAL_SCENARIOS || 'normal,fault,tail,compliance')
    .split(',')
    .map((item) => item.trim())
    .filter(Boolean);

  if (scenarios.includes('normal')) {
    console.log(`\n=== NORMAL (${SAMPLE_SIZES.normal} runs / variant / case) ===`);
    for (const caseDef of BUSINESS_CASES) {
      for (const runConfig of NORMAL_CONFIGS) {
        for (let i = 0; i < SAMPLE_SIZES.normal; i += 1) {
          const label = `${caseDef.id.padEnd(8)} ${runConfig.variant.padEnd(12)} run ${i + 1}/${SAMPLE_SIZES.normal}`;
          const started = Date.now();
          const record = await executeRun(caseDef, runConfig, i, judgeEngine);
          normalRecords.push(record);
          console.log(
            `[normal] ${label} -> ${record.status} passed=${record.passed} ${record.latencyMs}ms${record.judgeScore ? ` judge=${Math.round(record.judgeScore)}` : ''} (${Date.now() - started}ms)`,
          );
          saveExperiments(buildDataset());
        }
      }
    }
  }

  if (scenarios.includes('fault')) {
    console.log(`\n=== FAULT (${SAMPLE_SIZES.fault} runs / variant / case) ===`);
    for (const caseDef of BUSINESS_CASES) {
      for (const runConfig of FAULT_CONFIGS) {
        for (let i = 0; i < SAMPLE_SIZES.fault; i += 1) {
          const label = `${caseDef.id.padEnd(8)} ${runConfig.variant.padEnd(12)} run ${i + 1}/${SAMPLE_SIZES.fault}`;
          const started = Date.now();
          const record = await executeRun(caseDef, runConfig, i, judgeEngine);
          faultRecords.push(record);
          console.log(
            `[fault] ${label} -> ${record.status} passed=${record.passed} ${record.latencyMs}ms (${Date.now() - started}ms)`,
          );
          saveExperiments(buildDataset());
        }
      }
    }
  }

  if (scenarios.includes('tail')) {
    console.log(`\n=== TAIL (${SAMPLE_SIZES.tail} runs / variant / case) ===`);
    for (const caseDef of BUSINESS_CASES) {
      for (const runConfig of TAIL_CONFIGS) {
        for (let i = 0; i < SAMPLE_SIZES.tail; i += 1) {
          const label = `${caseDef.id.padEnd(8)} ${runConfig.variant.padEnd(12)} run ${i + 1}/${SAMPLE_SIZES.tail}`;
          const started = Date.now();
          const record = await executeRun(caseDef, runConfig, i, judgeEngine);
          tailRecords.push(record);
          console.log(
            `[tail] ${label} -> ${record.status} passed=${record.passed} ${record.latencyMs}ms (${Date.now() - started}ms)`,
          );
          saveExperiments(buildDataset());
        }
      }
    }
  }

  if (scenarios.includes('compliance')) {
    console.log(`\n=== COMPLIANCE (${SAMPLE_SIZES.compliance} runs) ===`);
    const caseDef = getCaseById('compliance');
    if (!caseDef) throw new Error('Compliance demo case is missing');
    for (let i = 0; i < SAMPLE_SIZES.compliance; i += 1) {
      resetCircuit();
      const result = await runOrchestration({
        caseDef,
        input: caseDef.defaultInput,
        mode: 'route',
      });
      saveRun(result, 'compliance');
      complianceRecords.push(toRecord(result, caseDef, 'route', 'compliance'));
      complianceSamples.push({
        runId: result.runId,
        caseId: result.caseId,
        createdAt: result.createdAt,
        inputHits: result.compliance.input.hits.length,
        outputHits: result.compliance.output?.hits.length || 0,
        inputStatus: result.compliance.input.status,
        outputStatus: result.compliance.output?.status || null,
        finalText: result.finalText,
        compliance: result.compliance,
        trace: result.trace,
      });
      console.log(
        `[compliance] run ${i + 1}/${SAMPLE_SIZES.compliance} -> ${result.status} inputHits=${result.compliance.input.hits.length} outputHits=${result.compliance.output?.hits.length || 0}`,
      );
      saveExperiments(buildDataset());
    }
  }

  const dataset = buildDataset();
  saveExperiments(dataset);
  console.log('\n=== DONE ===');
  console.log(`Saved data/experiments.json (${dataset.raw.length} records)`);
  console.log(`Engines: ${activeEngines.map((engine) => `${engine.name} (${engine.model})`).join(' + ')}`);
}

main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
