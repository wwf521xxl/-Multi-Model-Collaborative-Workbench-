import type { Metadata } from 'next';
import { CompareDashboard } from '@/components/compare-dashboard';
import { loadExperiments } from '@/lib/experiments';

export const metadata: Metadata = {
  title: '对比实验',
  description: '单模型与多引擎协同在正常、故障注入和尾延迟场景下的完成率、延迟与成本对比。',
};

export const dynamic = 'force-dynamic';

export default function ComparePage() {
  return <CompareDashboard dataset={loadExperiments()} />;
}
