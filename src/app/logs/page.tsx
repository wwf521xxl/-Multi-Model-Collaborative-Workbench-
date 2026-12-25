import type { Metadata } from 'next';
import { Suspense } from 'react';
import { LogsExplorer } from '@/components/logs-explorer';
import { ALL_CASES, CUSTOM_CASE } from '@/lib/cases';
import { getStats } from '@/lib/db';
import { getEngineStatuses } from '@/lib/engines';

export const metadata: Metadata = {
  title: '调度日志',
  description: '查看每次多模型调度的完整 trace、容灾切换与合规命中记录。',
};

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export default function LogsPage() {
  return (
    <Suspense
      fallback={
        <div className="mx-auto max-w-7xl px-5 py-16 text-sm text-muted-foreground">正在加载日志…</div>
      }
    >
      <LogsExplorer
        engines={getEngineStatuses()}
        cases={[...ALL_CASES, CUSTOM_CASE].map((item) => ({
          id: item.id,
          name: item.shortName,
        }))}
        initialStats={getStats()}
      />
    </Suspense>
  );
}
