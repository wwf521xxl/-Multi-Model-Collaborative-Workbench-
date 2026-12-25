import fs from 'node:fs';
import path from 'node:path';
import type { Metadata } from 'next';
import { ReportView } from '@/components/report-view';
import { loadExperiments } from '@/lib/experiments';
import { getJudgeRuntimeStatus } from '@/lib/engines';
import type { ReportEvidence, ReportJudge } from '@/lib/report-types';

export const metadata: Metadata = {
  title: '对比报告',
  description: '多模型协同较单模型在任务完成率、尾延迟与容灾能力上的对比报告。',
};

export const dynamic = 'force-dynamic';

function readJson<T>(relativePath: string): T | null {
  try {
    return JSON.parse(
      fs.readFileSync(path.resolve(/*turbopackIgnore: true*/ process.cwd(), relativePath), 'utf8'),
    ) as T;
  } catch {
    return null;
  }
}

export default function ReportPage() {
  const evidence: ReportEvidence = {
    manifest: readJson<ReportEvidence['manifest']>('data/EVIDENCE_MANIFEST.json'),
    smoke: readJson<ReportEvidence['smoke']>('data/cross-vendor-smoke.json'),
    realFault: readJson<ReportEvidence['realFault']>('data/real-fault-smoke.json'),
    a11y: readJson<ReportEvidence['a11y']>('data/a11y-report.json'),
    manualA11y: readJson<ReportEvidence['manualA11y']>('data/manual-a11y-report.json'),
  };
  const judge: ReportJudge = getJudgeRuntimeStatus();
  return <ReportView dataset={loadExperiments()} evidence={evidence} judge={judge} />;
}
