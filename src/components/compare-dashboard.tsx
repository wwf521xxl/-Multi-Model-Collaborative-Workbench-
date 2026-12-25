'use client';

import { useMemo, useState } from 'react';
import Link from 'next/link';
import {
  ArrowUpRight,
  BarChart3,
  Clock,
  Download,
  GitCompareArrows,
  ShieldAlert,
  Zap,
} from 'lucide-react';
import { MetricBarChart } from '@/components/experiment-charts';
import { Badge } from '@/components/ui/badge';
import {
  VARIANT_COLORS,
  formatMs,
  formatPercent,
  formatTokens,
} from '@/lib/format';
import { cn } from '@/lib/utils';
import type { ExperimentAggregate, ExperimentDataset } from '@/lib/types';

type ScenarioKey = 'normal' | 'fault' | 'tail';

const scenarioMeta: Record<
  ScenarioKey,
  { label: string; icon: typeof BarChart3; description: string; evaluationNote: string }
> = {
  normal: {
    label: '正常场景',
    icon: BarChart3,
    description: '3 组业务任务，所有模型正常响应；对比完成率、检查项得分、尾延迟与 token 消耗。',
    evaluationNote: '完成率基于固定验收规则（格式、关键事实、结构化校验、合规与安全回复）。',
  },
  fault: {
    label: '故障注入',
    icon: Zap,
    description: '向主引擎注入 1.5s 超时，观察单模型与多引擎协同的完成率差异。',
    evaluationNote: '故障由请求级注入触发，日志标记 injected=true；单模型基线不做降级。',
  },
  tail: {
    label: '尾延迟场景',
    icon: Clock,
    description: '向 Pro 引擎注入 2.5s 慢响应，比较单模型与竞速并行的 p95 延迟。',
    evaluationNote: '慢响应不产生错误，只增加时延；竞速并行可在 Pro 变慢时由 Flash 先通过校验。',
  },
};

function findRow(rows: ExperimentAggregate[], variant: string): ExperimentAggregate | undefined {
  return rows.find((row) => row.variant === variant);
}

function headline(scenario: ScenarioKey, rows: ExperimentAggregate[]): string {
  const single = findRow(rows, 'single_pro');
  if (scenario === 'fault') {
    const flash = findRow(rows, 'single_flash');
    const route = findRow(rows, 'route');
    const hedge = findRow(rows, 'hedge');
    const fuse = findRow(rows, 'fuse');
    return `单模型 Pro 完成率 ${formatPercent(single?.completionRate)}、单 Flash ${formatPercent(flash?.completionRate)}；自动路由 ${formatPercent(route?.completionRate)}，竞速并行 ${formatPercent(hedge?.completionRate)}，融合评审 ${formatPercent(fuse?.completionRate)}。`;
  }
  if (scenario === 'tail') {
    const flash = findRow(rows, 'single_flash');
    const hedge = findRow(rows, 'hedge');
    return `单模型 Pro p95 ${formatMs(single?.p95LatencyMs)}；单 Flash p95 ${formatMs(flash?.p95LatencyMs)}；竞速并行 p95 ${formatMs(hedge?.p95LatencyMs)}。`;
  }
  const route = findRow(rows, 'route');
  const fuse = findRow(rows, 'fuse');
  const judged = rows.filter((row) => (row.judgeSamples || 0) > 0 && row.judgeScore !== null);
  const bestJudge = judged.length
    ? [...judged].sort((a, b) => (b.judgeScore || 0) - (a.judgeScore || 0))[0]
    : null;
  return `${`单模型 Pro 完成率 ${formatPercent(single?.completionRate)}；自动路由 ${formatPercent(route?.completionRate)}，融合评审 ${formatPercent(fuse?.completionRate)}。`}${bestJudge ? ` 评委抽检最高分为 ${bestJudge.label}（${Math.round(bestJudge.judgeScore || 0)}）。` : ''}`;
}

export function CompareDashboard({ dataset }: { dataset: ExperimentDataset | null }) {
  const [scenario, setScenario] = useState<ScenarioKey>('normal');

  const current = dataset ? dataset[scenario] : null;
  const meta = scenarioMeta[scenario];

  const sortedRows = useMemo(() => {
    if (!current) return [];
    return current.overall;
  }, [current]);

  if (!dataset || !current) {
    return (
      <div className="mx-auto max-w-7xl px-5 py-16">
        <div className="flex min-h-[360px] flex-col items-center justify-center rounded-2xl border border-dashed border-border bg-surface-muted/60 px-6 text-center">
          <span className="grid h-12 w-12 place-items-center rounded-2xl border border-border bg-surface-muted/60">
            <GitCompareArrows className="h-5 w-5 text-muted-foreground" />
          </span>
          <div className="mt-4 text-sm text-foreground/80">尚未生成对比实验数据</div>
          <p className="mt-2 max-w-md text-xs leading-relaxed text-muted-foreground">
            在项目根目录运行 <code className="rounded bg-surface-muted/60 px-1.5 py-0.5 font-mono text-info">pnpm eval</code>
            ，脚本会真实调用模型、写入 3 组业务用例的结果，并生成 data/experiments.json。
          </p>
        </div>
      </div>
    );
  }

  const sampleSize = dataset.sampleSizes[scenario];

  return (
    <div className="mx-auto max-w-7xl px-5 py-12">
      <div className="flex flex-wrap items-start justify-between gap-5">
        <div className="max-w-3xl">
          <div className="flex items-center gap-2 font-mono text-[10px] uppercase tracking-[0.22em] text-muted-foreground">
            <GitCompareArrows className="h-3.5 w-3.5 text-violet" />
            comparison lab / single vs multi
          </div>
          <h1 className="mt-4 text-3xl font-semibold tracking-[-0.035em] text-foreground sm:text-4xl">
            多引擎协同，对比单模型基线。
          </h1>
          <p className="mt-4 text-sm leading-7 text-muted-foreground">
            同一批业务任务、同一份验收规则下，分别运行单模型 Pro、单模型 Flash、自动路由、竞速并行与融合评审。
            正常场景看质量与成本，故障场景看完成率，尾延迟场景看 p95。
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <a
            href="/api/experiments"
            className="inline-flex h-9 items-center gap-1.5 rounded-xl border border-border bg-surface-muted/60 px-3 text-xs text-foreground/80 transition hover:border-border-strong hover:text-foreground"
          >
            <Download className="h-3.5 w-3.5" />
            下载原始数据
          </a>
          <Link
            href="/report"
            className="inline-flex h-9 items-center gap-1.5 rounded-xl border border-info-border bg-info-soft px-3 text-xs font-medium text-info transition hover:border-info-border hover:bg-info-soft"
          >
            查看完整报告
            <ArrowUpRight className="h-3.5 w-3.5" />
          </Link>
        </div>
      </div>

      <div className="mt-6 flex flex-wrap items-center gap-2">
        <Badge variant="cyan">{dataset.sampleSizes.normal} 次 / 变体 / 用例</Badge>
        <Badge variant="amber">{dataset.sampleSizes.fault} 次故障注入</Badge>
        <Badge variant="violet">{dataset.sampleSizes.tail} 次尾延迟</Badge>
        <Badge variant="emerald">3 组业务用例</Badge>
        <Badge variant="outline">
          生成于 {new Date(dataset.generatedAt).toLocaleString('zh-CN', { timeZone: 'Asia/Shanghai', hour12: false })}
        </Badge>
      </div>

      <div className="mt-8 grid gap-5 lg:grid-cols-12">
        <div className="lg:col-span-8">
          <div className="flex flex-wrap items-center gap-2">
            {(Object.keys(scenarioMeta) as ScenarioKey[]).map((key) => {
              const item = scenarioMeta[key];
              const Icon = item.icon;
              const active = scenario === key;
              return (
                <button
                  key={key}
                  type="button"
                  onClick={() => setScenario(key)}
                  className={cn(
                    'inline-flex items-center gap-2 rounded-xl border px-3.5 py-2 text-xs font-medium transition',
                    active
                      ? 'border-info-border bg-info-soft text-info ring-1 ring-info/10'
                      : 'border-border bg-surface-muted/60 text-muted-foreground hover:border-border-strong hover:text-foreground',
                  )}
                >
                  <Icon className={cn('h-3.5 w-3.5', active ? 'text-info' : 'text-muted-foreground')} />
                  {item.label}
                </button>
              );
            })}
          </div>

          <div className="mt-4 rounded-2xl border border-border bg-card/90 p-5 backdrop-blur-xl">
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div>
                <div className="font-mono text-[10px] uppercase tracking-[0.2em] text-muted-foreground">
                  {scenario} scenario
                </div>
                <h2 className="mt-2 text-lg font-semibold tracking-tight text-foreground">
                  {meta.label}
                </h2>
                <p className="mt-2 max-w-2xl text-xs leading-relaxed text-muted-foreground">
                  {meta.description}
                </p>
              </div>
              <Badge variant="outline">{sampleSize} runs / variant / case</Badge>
            </div>
            <div className="mt-4 rounded-xl border border-info-border bg-info-soft px-3.5 py-3 text-xs leading-relaxed text-foreground/80">
              <span className="font-mono text-[10px] uppercase tracking-[0.16em] text-info">finding </span>
              <span className="ml-2">{headline(scenario, sortedRows)}</span>
            </div>
            <p className="mt-3 text-[10px] leading-relaxed text-muted-foreground">{meta.evaluationNote}</p>
          </div>

          <div className="mt-5 grid gap-5 sm:grid-cols-2">
            <div className="rounded-2xl border border-border bg-card/90 p-5 backdrop-blur-xl">
              <div className="flex items-center justify-between">
                <div>
                  <div className="font-mono text-[10px] uppercase tracking-[0.18em] text-muted-foreground">
                    completion rate
                  </div>
                  <div className="mt-1 text-sm font-medium text-foreground">任务完成率</div>
                </div>
                <Badge variant="emerald">越高越好</Badge>
              </div>
              <div className="mt-4">
                <MetricBarChart
                  data={sortedRows}
                  dataKey="completionRate"
                  valueFormatter={(value) => `${Math.round(value * 100)}%`}
                  axisFormatter={(value) => `${Math.round(value * 100)}%`}
                  yDomain={[0, 1]}
                  label="任务完成率"
                />
              </div>
            </div>

            <div className="rounded-2xl border border-border bg-card/90 p-5 backdrop-blur-xl">
              <div className="flex items-center justify-between">
                <div>
                  <div className="font-mono text-[10px] uppercase tracking-[0.18em] text-muted-foreground">
                    p95 latency
                  </div>
                  <div className="mt-1 text-sm font-medium text-foreground">p95 端到端延迟</div>
                </div>
                <Badge variant="amber">越低越好</Badge>
              </div>
              <div className="mt-4">
                <MetricBarChart
                  data={sortedRows}
                  dataKey="p95LatencyMs"
                  valueFormatter={(value) => formatMs(value)}
                  axisFormatter={(value) => formatMs(value)}
                  label="p95 延迟"
                />
              </div>
            </div>

            <div className="rounded-2xl border border-border bg-card/90 p-5 backdrop-blur-xl">
              <div className="flex items-center justify-between">
                <div>
                  <div className="font-mono text-[10px] uppercase tracking-[0.18em] text-muted-foreground">
                    mean tokens
                  </div>
                  <div className="mt-1 text-sm font-medium text-foreground">平均 Token 消耗</div>
                </div>
                <Badge variant="cyan">效率</Badge>
              </div>
              <div className="mt-4">
                <MetricBarChart
                  data={sortedRows}
                  dataKey="meanTokens"
                  valueFormatter={(value) => formatTokens(value)}
                  axisFormatter={(value) => formatTokens(value)}
                  label="平均 Token"
                />
              </div>
            </div>

            <div className="rounded-2xl border border-border bg-card/90 p-5 backdrop-blur-xl">
              <div className="flex items-center justify-between">
                <div>
                  <div className="font-mono text-[10px] uppercase tracking-[0.18em] text-muted-foreground">
                    check score
                  </div>
                  <div className="mt-1 text-sm font-medium text-foreground">检查项得分</div>
                </div>
                <Badge variant="violet">0—100</Badge>
              </div>
              <div className="mt-4">
                <MetricBarChart
                  data={sortedRows}
                  dataKey="meanScore"
                  valueFormatter={(value) => `${Math.round(value)}`}
                  axisFormatter={(value) => `${Math.round(value)}`}
                  yDomain={[0, 100]}
                  label="检查项得分"
                />
              </div>
            </div>
          </div>

          <div className="mt-5 rounded-2xl border border-border bg-card/90 p-5 backdrop-blur-xl">
            <div className="flex items-center justify-between">
              <div>
                <div className="font-mono text-[10px] uppercase tracking-[0.18em] text-muted-foreground">
                  overall table
                </div>
                <div className="mt-1 text-sm font-medium text-foreground">跨用例汇总</div>
              </div>
              <ShieldAlert className="h-4 w-4 text-muted-foreground" />
            </div>
            <div className="mt-4 overflow-x-auto">
              <table className="w-full min-w-[680px] border-collapse text-left text-xs">
                <thead>
                  <tr className="border-b border-border font-mono text-[9px] uppercase tracking-[0.12em] text-muted-foreground">
                    <th className="py-2 pr-3 font-normal">方案</th>
                    <th className="py-2 pr-3 font-normal">Runs</th>
                    <th className="py-2 pr-3 font-normal">完成率</th>
                    <th className="py-2 pr-3 font-normal">检查项得分</th>
                    <th className="py-2 pr-3 font-normal">p95 延迟</th>
                    <th className="py-2 pr-3 font-normal">平均 Token</th>
                    <th className="py-2 font-normal">评委抽检</th>
                  </tr>
                </thead>
                <tbody>
                  {sortedRows.map((row) => (
                    <tr key={row.variant} className="border-b border-border text-foreground/80">
                      <td className="py-2.5 pr-3">
                        <span className="inline-flex items-center gap-2">
                          <span
                            className="h-2 w-2 rounded-full"
                            style={{ background: VARIANT_COLORS[row.variant] || 'var(--chart-route)' }}
                          />
                          {row.label}
                        </span>
                      </td>
                      <td className="py-2.5 pr-3 font-mono text-[10px] text-muted-foreground">{row.runs}</td>
                      <td className="py-2.5 pr-3">{formatPercent(row.completionRate)}</td>
                      <td className="py-2.5 pr-3">{Math.round(row.meanScore)}</td>
                      <td className="py-2.5 pr-3">{formatMs(row.p95LatencyMs)}</td>
                      <td className="py-2.5 pr-3">{formatTokens(row.meanTokens)}</td>
                      <td className="py-2.5">
                        {row.judgeSamples > 0 && row.judgeScore !== null
                          ? `${Math.round(row.judgeScore)}（${row.judgeSamples} 份）`
                          : '—'}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>

          <div className="mt-5 grid gap-5 sm:grid-cols-3">
            {current.byCase.map((caseBlock) => (
              <div
                key={caseBlock.caseId}
                className="rounded-2xl border border-border bg-card/90 p-4 backdrop-blur-xl"
              >
                <div className="font-mono text-[9px] uppercase tracking-[0.16em] text-muted-foreground">
                  {caseBlock.caseId}
                </div>
                <div className="mt-1 text-xs font-medium text-foreground">{caseBlock.caseName}</div>
                <div className="mt-3 space-y-2">
                  {caseBlock.rows.map((row) => (
                    <div key={row.variant} className="space-y-1">
                      <div className="flex items-center justify-between gap-2 text-[10px]">
                        <span className="inline-flex items-center gap-1.5 text-muted-foreground">
                          <span
                            className="h-1.5 w-1.5 rounded-full"
                            style={{ background: VARIANT_COLORS[row.variant] || 'var(--chart-route)' }}
                          />
                          {row.label}
                        </span>
                        <span className="font-mono text-foreground/80">{formatPercent(row.completionRate)}</span>
                      </div>
                      <div className="h-1 overflow-hidden rounded-full bg-surface-muted/60">
                        <div
                          className="h-full rounded-full"
                          style={{
                            width: `${Math.round(row.completionRate * 100)}%`,
                            background: VARIANT_COLORS[row.variant] || 'var(--chart-route)',
                          }}
                        />
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            ))}
          </div>
        </div>

        <div className="space-y-5 lg:col-span-4">
          <div className="rounded-2xl border border-border bg-card/90 p-5 backdrop-blur-xl">
            <div className="font-mono text-[10px] uppercase tracking-[0.2em] text-muted-foreground">
              how to read
            </div>
            <h2 className="mt-2 text-base font-semibold tracking-tight text-foreground">如何解读这组对比</h2>
            <div className="mt-4 space-y-3 text-xs leading-relaxed text-muted-foreground">
              <p>
                <span className="text-foreground">正常场景</span>：先看完成率是否不低于最强单模型，再看独立评委抽检分与规则得分是否带来可验证的质量增益。单 Flash 在正常场景本身已很快；融合评审需要更高 token 与延迟，因此默认模式仍是自动路由。
              </p>
              <p>
                <span className="text-foreground">故障注入</span>：单模型 Pro 与单 Flash 基线在超时时没有降级路径，完成率会掉到 0；自动路由与融合仍保持可用；竞速在个别上游网络抖动下可能失败，说明并行不能消除所有网络故障。
              </p>
              <p>
                <span className="text-foreground">尾延迟</span>：竞速并行在 Pro 变慢时可由 Flash 先通过校验；代价是更多 token 消耗与更复杂的判别逻辑。
              </p>
            </div>
          </div>

          <div className="rounded-2xl border border-border bg-card/90 p-5 backdrop-blur-xl">
            <div className="font-mono text-[10px] uppercase tracking-[0.2em] text-muted-foreground">
              legend
            </div>
            <div className="mt-3 space-y-2">
              {sortedRows.map((row) => (
                <div key={row.variant} className="flex items-center justify-between text-[11px]">
                  <span className="inline-flex items-center gap-2 text-muted-foreground">
                    <span
                      className="h-2 w-2 rounded-full"
                      style={{ background: VARIANT_COLORS[row.variant] || 'var(--chart-route)' }}
                    />
                    {row.label}
                  </span>
                  <span className="font-mono text-[10px] text-muted-foreground">{row.variant}</span>
                </div>
              ))}
            </div>
          </div>

          <div className="rounded-2xl border border-warning-border bg-warning-soft p-5">
            <div className="flex items-center gap-2">
              <ShieldAlert className="h-4 w-4 text-warning" />
              <span className="font-mono text-[10px] uppercase tracking-[0.18em] text-warning">
                limitation
              </span>
            </div>
            <p className="mt-2 text-xs leading-relaxed text-muted-foreground">
              样本量为 5/3/3/2，仍以工程可用性为主；评委为独立 Qwen，若 Qwen 是该次候选则跳过抽检，抽检分只作参考。
              完整原始数据、失败样本与复现步骤见对比报告。
            </p>
            <Link
              href="/report"
              className="mt-3 inline-flex items-center gap-1 text-xs text-info transition hover:text-info"
            >
              阅读完整报告
              <ArrowUpRight className="h-3.5 w-3.5" />
            </Link>
          </div>
        </div>
      </div>
    </div>
  );
}
