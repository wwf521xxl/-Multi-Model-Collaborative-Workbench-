import type { Metadata } from 'next';
import Link from 'next/link';
import {
  ArrowRight,
  CheckCircle2,
  Clock,
  FileText,
  FlaskConical,
  Headphones,
  Megaphone,
  ShieldAlert,
  Sparkles,
  Target,
  type LucideIcon,
} from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { BUSINESS_CASES, CUSTOM_CASE, DEMO_CASES } from '@/lib/cases';
import { cn } from '@/lib/utils';
import type { BusinessCase } from '@/lib/types';

export const metadata: Metadata = {
  title: '用例库',
  description: '多模型协同调度台的 3 组业务用例、合规演练与自定义任务入口。',
};

const icons: Record<BusinessCase['icon'], LucideIcon> = {
  megaphone: Megaphone,
  'file-text': FileText,
  headphones: Headphones,
  'shield-alert': ShieldAlert,
  sparkles: Sparkles,
};

const riskLabels: Record<BusinessCase['risk'], { label: string; variant: 'emerald' | 'amber' | 'rose' }> = {
  low: { label: '低风险', variant: 'emerald' },
  medium: { label: '中风险', variant: 'amber' },
  high: { label: '高风险', variant: 'rose' },
};

function RunLink({ caseId, label = '打开并运行' }: { caseId: string; label?: string }) {
  return (
    <Link
      href={`/?case=${caseId}`}
      className="inline-flex h-9 items-center gap-1.5 rounded-xl border border-info-border bg-info-soft px-3 text-xs font-medium text-info transition hover:border-info-border hover:bg-info-soft"
    >
      {label}
      <ArrowRight className="h-3.5 w-3.5" />
    </Link>
  );
}

export default function CasesPage() {
  return (
    <div className="mx-auto max-w-7xl px-5 py-12">
      <div className="max-w-3xl">
        <div className="flex items-center gap-2 font-mono text-[10px] uppercase tracking-[0.22em] text-muted-foreground">
          <FlaskConical className="h-3.5 w-3.5 text-info/80" />
          evaluation set / 0324
        </div>
        <h1 className="mt-4 text-3xl font-semibold tracking-[-0.035em] text-foreground sm:text-4xl">
          三组业务场景，一套可复盘的验收口径。
        </h1>
        <p className="mt-4 text-sm leading-7 text-muted-foreground">
          每个用例都有明确的输入、交付物和可检查的成功标准。业务用例 01—03 用于对比单模型与多引擎协同；
          合规演练用于展示敏感词触发、改写与输出复检的完整链路。
          当前演示数据为高仿真脱敏样例，替换真实业务数据只需修改用例输入。
        </p>
      </div>

      <div className="mt-10 grid gap-4 lg:grid-cols-3">
        {BUSINESS_CASES.map((item, index) => {
          const Icon = icons[item.icon] || Sparkles;
          const risk = riskLabels[item.risk];
          return (
            <Card key={item.id} className="flex flex-col">
              <CardHeader>
                <div className="flex items-start justify-between gap-3">
                  <div className="flex items-center gap-3">
                    <span className="grid h-10 w-10 place-items-center rounded-xl border border-info-border bg-info-soft text-info">
                      <Icon className="h-5 w-5" />
                    </span>
                    <div>
                      <div className="font-mono text-[10px] uppercase tracking-[0.16em] text-muted-foreground">
                        case {String(index + 1).padStart(2, '0')}
                      </div>
                      <CardTitle className="mt-1 text-sm">{item.name}</CardTitle>
                    </div>
                  </div>
                  <Badge variant={risk.variant}>{risk.label}</Badge>
                </div>
              </CardHeader>
              <CardContent className="flex flex-1 flex-col pt-4">
                <p className="text-xs leading-relaxed text-muted-foreground">{item.description}</p>
                <div className="mt-4 rounded-xl border border-border bg-surface-muted/60 p-3">
                  <div className="mb-1.5 font-mono text-[9px] uppercase tracking-[0.16em] text-muted-foreground">
                    input preview
                  </div>
                  <div className="mask-fade-b max-h-28 overflow-hidden whitespace-pre-line text-[10px] leading-5 text-muted-foreground">
                    {item.defaultInput.slice(0, 260)}
                    {item.defaultInput.length > 260 ? '…' : ''}
                  </div>
                </div>
                <div className="mt-4">
                  <div className="mb-2 flex items-center gap-1.5 font-mono text-[9px] uppercase tracking-[0.16em] text-muted-foreground">
                    <Target className="h-3 w-3 text-success/70" />
                    success criteria
                  </div>
                  <ul className="space-y-1.5">
                    {item.successCriteria.map((criterion) => (
                      <li key={criterion} className="flex items-start gap-1.5 text-[11px] leading-relaxed text-muted-foreground">
                        <CheckCircle2 className="mt-0.5 h-3 w-3 shrink-0 text-success/70" />
                        {criterion}
                      </li>
                    ))}
                  </ul>
                </div>
                <div className="mt-auto flex items-center justify-between border-t border-border pt-4">
                  <span className="inline-flex items-center gap-1.5 font-mono text-[10px] text-muted-foreground">
                    <Clock className="h-3 w-3" />
                    {item.requiresJson ? '结构化输出' : '文本输出'}
                  </span>
                  <RunLink caseId={item.id} />
                </div>
              </CardContent>
            </Card>
          );
        })}
      </div>

      <div className="mt-8 grid gap-4 lg:grid-cols-2">
        {DEMO_CASES.map((item) => {
          const Icon = icons[item.icon] || ShieldAlert;
          return (
            <Card key={item.id} className={cn('overflow-hidden border-warning-border')}>
              <div className="pointer-events-none absolute inset-x-0 -top-20 h-40 bg-gradient-to-b from-warning/[0.08] to-transparent blur-2xl" />
              <CardHeader className="relative">
                <div className="flex items-center gap-3">
                  <span className="grid h-10 w-10 place-items-center rounded-xl border border-warning-border bg-warning-soft text-warning">
                    <Icon className="h-5 w-5" />
                  </span>
                  <div>
                    <div className="font-mono text-[10px] uppercase tracking-[0.16em] text-warning/70">
                      compliance drill
                    </div>
                    <CardTitle className="mt-1 text-sm">{item.name}</CardTitle>
                  </div>
                </div>
                <Badge variant="amber">演示</Badge>
              </CardHeader>
              <CardContent className="relative pt-4">
                <p className="text-xs leading-relaxed text-muted-foreground">{item.description}</p>
                <div className="mt-3 rounded-xl border border-warning-border bg-surface-muted/60 p-3 text-[11px] leading-relaxed text-muted-foreground">
                  输入中写入“国家级 / 100%有效 / 根治 / 零风险”等广告法极限词；输入过滤会先命中、改写并留存日志，输出再做一次复检。
                </div>
                <div className="mt-4 flex items-center justify-between">
                  <span className="font-mono text-[10px] uppercase tracking-[0.14em] text-muted-foreground">
                    input → rewrite → output recheck
                  </span>
                  <RunLink caseId={item.id} label="打开合规演练" />
                </div>
              </CardContent>
            </Card>
          );
        })}

        <Card>
          <CardHeader>
            <div className="flex items-center gap-3">
              <span className="grid h-10 w-10 place-items-center rounded-xl border border-violet-border bg-violet-soft text-violet">
                <Sparkles className="h-5 w-5" />
              </span>
              <div>
                <div className="font-mono text-[10px] uppercase tracking-[0.16em] text-muted-foreground">
                  custom task
                </div>
                <CardTitle className="mt-1 text-sm">{CUSTOM_CASE.name}</CardTitle>
              </div>
            </div>
            <Badge variant="violet">自由输入</Badge>
          </CardHeader>
          <CardContent className="pt-4">
            <p className="text-xs leading-relaxed text-muted-foreground">
              输入任意业务任务，选择路由、竞速或融合模式；适合现场临时出题或验证不同调度策略。
            </p>
            <div className="mt-3 rounded-xl border border-border bg-surface-muted/60 p-3 text-[11px] leading-relaxed text-muted-foreground">
              建议覆盖：多步骤分析、结构化 JSON、需要交叉验证的决策、包含敏感词的文案改写。
            </div>
            <div className="mt-4 flex items-center justify-between">
              <span className="font-mono text-[10px] uppercase tracking-[0.14em] text-muted-foreground">
                any task · any mode
              </span>
              <RunLink caseId={CUSTOM_CASE.id} label="打开自定义任务" />
            </div>
          </CardContent>
        </Card>
      </div>

      <div className="mt-10 rounded-2xl border border-border bg-surface-muted/60 p-5">
        <div className="font-mono text-[10px] uppercase tracking-[0.2em] text-muted-foreground">
          evaluation protocol
        </div>
        <div className="mt-3 grid gap-4 text-xs leading-relaxed text-muted-foreground sm:grid-cols-3">
          <div>
            <div className="font-medium text-foreground">单模型基线</div>
            <p className="mt-1">
              直接调用一个模型，不做重试、不做交叉验证，用于衡量多引擎协同的净增益。
            </p>
          </div>
          <div>
            <div className="font-medium text-foreground">多引擎协同</div>
            <p className="mt-1">
              自动路由、竞速并行、融合评审三种模式分别对应成本/延迟、尾延迟和质量目标。
            </p>
          </div>
          <div>
            <div className="font-medium text-foreground">容灾与合规</div>
            <p className="mt-1">
              超时、429、500、非法 Key 均走同一套状态机；敏感词命中、改写、拦截均写入同一条 trace。
            </p>
          </div>
        </div>
      </div>
    </div>
  );
}
