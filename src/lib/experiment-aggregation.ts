import type { EvalRecord, ExperimentDataset } from './types';

export function median(values: number[]): number {
  if (values.length === 0) return 0;
  const sorted = [...values].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  if (sorted.length % 2 === 0) return (sorted[mid - 1] + sorted[mid]) / 2;
  return sorted[mid];
}

export function percentile95(values: number[]): number {
  if (values.length === 0) return 0;
  const sorted = [...values].sort((a, b) => a - b);
  const index = Math.min(sorted.length - 1, Math.ceil(0.95 * sorted.length) - 1);
  return sorted[Math.max(0, index)];
}

export function summarizeJudgeScores(
  rows: Array<Pick<EvalRecord, 'judgeScore'>>,
): { judgeScore: number | null; judgeSamples: number } {
  const scores = rows
    .map((row) => row.judgeScore)
    .filter((score): score is number => typeof score === 'number');
  return {
    judgeScore: scores.length ? scores.reduce((sum, score) => sum + score, 0) / scores.length : null,
    judgeSamples: scores.length,
  };
}

export function applyJudgeAggregates(
  dataset: Pick<ExperimentDataset, 'raw' | 'normal'>,
): void {
  const records = dataset.raw.filter((record) => record.scenario === 'normal');
  for (const target of dataset.normal.overall) {
    Object.assign(
      target,
      summarizeJudgeScores(records.filter((record) => record.variant === target.variant)),
    );
  }
  for (const item of dataset.normal.byCase) {
    for (const target of item.rows) {
      Object.assign(
        target,
        summarizeJudgeScores(
          records.filter(
            (record) => record.caseId === item.caseId && record.variant === target.variant,
          ),
        ),
      );
    }
  }
}
