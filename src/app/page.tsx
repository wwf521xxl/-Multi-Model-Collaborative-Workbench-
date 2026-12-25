import { Workbench } from '@/components/workbench';
import { ALL_CASES, CUSTOM_CASE } from '@/lib/cases';
import { getStats } from '@/lib/db';
import { getEngineStatuses } from '@/lib/engines';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export default async function HomePage({
  searchParams,
}: {
  searchParams: Promise<{ case?: string }>;
}) {
  const { case: caseParam } = await searchParams;
  return (
    <Workbench
      engines={getEngineStatuses()}
      cases={[...ALL_CASES, CUSTOM_CASE]}
      initialCaseId={caseParam}
      initialStats={getStats()}
      judgeEngineId={process.env.JUDGE_ENGINE || 'pro'}
    />
  );
}
