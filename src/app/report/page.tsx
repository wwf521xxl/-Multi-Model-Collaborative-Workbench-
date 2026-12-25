import type { Metadata } from 'next';
import { ReportView } from '@/components/report-view';
import { loadExperiments } from '@/lib/experiments';

export const metadata: Metadata = {
  title: '对比报告',
  description: '多模型协同较单模型在任务完成率、尾延迟与容灾能力上的对比报告。',
};

export const dynamic = 'force-dynamic';

export default function ReportPage() {
  return <ReportView dataset={loadExperiments()} />;
}
