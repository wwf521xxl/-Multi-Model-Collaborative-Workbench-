import type { Metadata } from 'next';
import { AdminConsole } from '@/components/admin-console';
import { getCircuitSnapshot } from '@/lib/circuit';
import { getComplianceLexicon } from '@/lib/compliance';
import { getStats } from '@/lib/db';
import { getEngineStatuses } from '@/lib/engines';
import { loadExperiments } from '@/lib/experiments';

export const metadata: Metadata = {
  title: '运行管理',
  description: '查看模型接入、熔断器状态、合规词表、运行参数与实验数据。',
};

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

function numberEnv(name: string, fallback: number): number {
  const value = Number(process.env[name]);
  return Number.isFinite(value) && value > 0 ? value : fallback;
}

export default function AdminPage() {
  const lexicon = getComplianceLexicon();
  const experiments = loadExperiments();

  return (
    <AdminConsole
      engines={getEngineStatuses()}
      initialCircuits={getCircuitSnapshot()}
      stats={getStats()}
      lexicon={{
        adExtreme: lexicon.adExtreme,
        prohibitedCount: lexicon.prohibited.length,
        piiRules: lexicon.piiRules,
        injectionPatterns: lexicon.injectionPatterns,
      }}
      runtime={{
        databasePath: process.env.DATABASE_PATH || './data/workbench.sqlite',
        judgeEngine: process.env.JUDGE_ENGINE || 'pro',
        reasoningEffort: process.env.REASONING_EFFORT || 'low',
        maxInputChars: numberEnv('MAX_INPUT_CHARS', 12000),
        circuitFailureThreshold: numberEnv('CIRCUIT_FAILURE_THRESHOLD', 3),
        circuitOpenMs: numberEnv('CIRCUIT_OPEN_MS', 30_000),
      }}
      experiments={
        experiments
          ? {
              generatedAt: experiments.generatedAt,
              normal: experiments.sampleSizes.normal,
              fault: experiments.sampleSizes.fault,
              tail: experiments.sampleSizes.tail,
              compliance: experiments.sampleSizes.compliance,
            }
          : null
      }
    />
  );
}
