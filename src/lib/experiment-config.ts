import type { Scenario } from './types';

export interface SampleSizes {
  normal: number;
  fault: number;
  tail: number;
  compliance: number;
}

const DEFAULTS: SampleSizes = { normal: 5, fault: 3, tail: 3, compliance: 2 };
const ENV_KEYS: Record<Scenario, string> = {
  normal: 'EVAL_SAMPLE_NORMAL',
  fault: 'EVAL_SAMPLE_FAULT',
  tail: 'EVAL_SAMPLE_TAIL',
  compliance: 'EVAL_SAMPLE_COMPLIANCE',
};

function parseCount(raw: string | undefined, fallback: number): number {
  if (!raw) return fallback;
  const value = Number(raw);
  return Number.isFinite(value) && value > 0 ? Math.floor(value) : fallback;
}

export function getSampleSizes(): SampleSizes {
  return {
    normal: parseCount(process.env[ENV_KEYS.normal], DEFAULTS.normal),
    fault: parseCount(process.env[ENV_KEYS.fault], DEFAULTS.fault),
    tail: parseCount(process.env[ENV_KEYS.tail], DEFAULTS.tail),
    compliance: parseCount(process.env[ENV_KEYS.compliance], DEFAULTS.compliance),
  };
}
