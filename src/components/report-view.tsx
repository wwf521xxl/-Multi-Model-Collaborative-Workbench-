'use client';

import Link from 'next/link';
import {
  AlertTriangle,
  ArrowUpRight,
  BarChart3,
  Clock,
  Download,
  ExternalLink,
  FileText,
  FlaskConical,
  Printer,
  ShieldAlert,
  ShieldCheck,
} from 'lucide-react';
import { CompliancePanel } from '@/components/compliance-panel';
import { MetricBarChart } from '@/components/experiment-charts';
import { TraceTimeline } from '@/components/trace-timeline';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import {
  VARIANT_COLORS,
  formatDateTime,
  formatMs,
  formatPercent,
  formatTokens,
} from '@/lib/format';
import type { ExperimentAggregate, ExperimentDataset } from '@/lib/types';
import type { ReportEvidence, ReportJudge } from '@/lib/report-types';

function findRow(rows: ExperimentAggregate[], variant: string): ExperimentAggregate | undefined {
  return rows.find((row) => row.variant === variant);
}

function ReportTable({
  rows,
  showJudge = false,
}: {
  rows: ExperimentAggregate[];
  showJudge?: boolean;
}) {
  return (
    <div className="overflow-x-auto">
      <table className="w-full min-w-[680px] border-collapse text-left text-xs">
        <thead>
          <tr className="border-b border-border font-mono text-[9px] uppercase tracking-[0.12em] text-muted-foreground">
            <th className="py-2 pr-3 font-normal">方案</th>
            <th className="py-2 pr-3 font-normal">Runs</th>
            <th className="py-2 pr-3 font-normal">完成率</th>
            <th className="py-2 pr-3 font-normal">检查项得分</th>
            <th className="py-2 pr-3 font-normal">p95 延迟</th>
            <th className="py-2 pr-3 font-normal">平均 Token</th>
            {showJudge && <th className="py-2 font-normal">评委抽检</th>}
          </tr>
        </thead>
        <tbody>
          {rows.map((row) => (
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
              {showJudge && (
                <td className="py-2.5">
                  {row.judgeSamples > 0 && row.judgeScore !== null
                    ? `${Math.round(row.judgeScore)}（${row.judgeSamples} 份）`
                    : '—'}
                </td>
              )}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

const SMOKE_LABELS: Record<string, string> = {
  'single-qwen-copy': '单模型 Qwen（copy）',
  'hedge-copy': '竞速并行（copy）',
  'fuse-contract': '融合评审（contract）',
};

function ReportEvidenceSection({
  evidence,
  judge,
  dataset,
}: {
  evidence: ReportEvidence | null;
  judge: ReportJudge;
  dataset: ExperimentDataset;
}) {
  const smokeRuns = evidence?.smoke?.runs || [];
  const realFaultResults = evidence?.realFault?.results || [];
  const manual = evidence?.manualA11y;
  const judgeSamples = dataset.normal.overall
    .map((row) => `${row.label} ${row.judgeSamples}`)
    .join('、');
  const judgeEngineBreakdown = Object.entries(
    dataset.raw
      .filter((record) => record.scenario === 'normal' && typeof record.judgeScore === 'number')
      .reduce<Record<string, number>>((acc, record) => {
        const key = record.judgeEngineId || 'unknown';
        acc[key] = (acc[key] || 0) + 1;
        return acc;
      }, {}),
  )
    .map(([id, samples]) => `${id} ${samples}`)
    .join('、');
  const loginVerified =
    manual?.login?.initialFocus?.visible === true && manual.login.submittedWithEnter === true;
  const skipLinkVerified =
    manual?.skipLink?.focused?.visible === true && manual?.skipLink?.result?.mainFocused === true;
  const themeSteps = manual?.themeToggle?.length || 0;
  const quickRunVerified =
    manual?.quickRun?.found === true &&
    (manual.quickRun.traceLogCount || 0) > 0 &&
    manual.quickRun.traceTabAfterKeyboard?.logVisible === true;
  const chartsCount = manual?.charts?.count || 0;
  const chartsLabelled = manual?.charts?.labelled || 0;
  const noHorizontalOverflow =
    (manual?.zoom?.length || 0) > 0 &&
    (manual?.zoom || []).every(
      (item) => (item.scrollWidth || 0) <= (item.clientWidth || 0),
    );

  return (
    <Card className="mt-6">
      <CardHeader>
        <div>
          <Badge variant="cyan">evidence / top 3-5</Badge>
          <CardTitle className="mt-3 text-lg">跨供应商、真实故障与无障碍证据</CardTitle>
        </div>
      </CardHeader>
      <CardContent className="space-y-6 pt-3">
        {evidence?.manifest && (
          <p className="rounded-lg border border-border bg-surface-muted/60 px-3 py-2 font-mono text-[9px] leading-5 text-muted-foreground">
            证据清单代码提交{' '}
            {(evidence.manifest.codeCommit || evidence.manifest.currentCommit)?.slice(0, 12) || '—'} · dataset{' '}
            {evidence.manifest.dataset?.sha256?.slice(0, 12) || '—'} · records{' '}
            {evidence.manifest.dataset?.records ?? '—'}
            {evidence.manifest.dirtyWorktree ? ' · dirty worktree' : ''}
          </p>
        )}
        <section>
          <h2 className="text-sm font-semibold text-foreground">Top 3 · 跨供应商冒烟</h2>
          <p className="mt-1 text-xs leading-relaxed text-muted-foreground">
            真实调用验证 Qwen 适配器与跨供应商候选策略。
            {smokeRuns.length > 0
              ? ` 当前记录 ${smokeRuns.filter((run) => run.status === 'success').length}/${smokeRuns.length} 成功。`
              : ' 尚未生成冒烟数据。'}
          </p>
          {smokeRuns.length > 0 && (
            <div className="mt-3 overflow-x-auto">
              <table className="w-full min-w-[620px] border-collapse text-left text-xs">
                <thead>
                  <tr className="border-b border-border font-mono text-[9px] uppercase tracking-[0.12em] text-muted-foreground">
                    <th className="py-2 pr-3 font-normal">场景</th>
                    <th className="py-2 pr-3 font-normal">结果</th>
                    <th className="py-2 pr-3 font-normal">端到端</th>
                    <th className="py-2 pr-3 font-normal">Tokens</th>
                    <th className="py-2 pr-3 font-normal">检查项</th>
                    <th className="py-2 font-normal">备注</th>
                  </tr>
                </thead>
                <tbody>
                  {smokeRuns.map((run) => (
                    <tr key={run.label} className="border-b border-border text-foreground/80">
                      <td className="py-2.5 pr-3">{SMOKE_LABELS[run.label] || run.label}</td>
                      <td className="py-2.5 pr-3">{run.status}</td>
                      <td className="py-2.5 pr-3">{formatMs(run.totalMs)}</td>
                      <td className="py-2.5 pr-3">{formatTokens(run.totalTokens)}</td>
                      <td className="py-2.5 pr-3">{run.evaluation?.score ?? '—'}</td>
                      <td className="py-2.5">{run.notes?.join('；') || '—'}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </section>

        <section>
          <h2 className="text-sm font-semibold text-foreground">Top 4 · 独立评委与真实故障 mock</h2>
          <div
            className={`mt-2 rounded-xl border px-3 py-2 text-xs leading-relaxed ${
              judge?.degraded
                ? 'border-warning-border bg-warning-soft text-warning'
                : 'border-success-border bg-success-soft text-success'
            }`}
          >
            {judge
              ? `当前配置评委：${judge.configuredId || '—'}；实际生效：${judge.effectiveName}${
                  judge.fallback ? '（回退）' : ''
                }${judge.overlapsCandidates ? '（与文本融合候选重叠）' : ''}。`
              : '当前没有可用的评委引擎。'}
            <span className="ml-1 text-foreground/70">
              历史抽检样本：{judgeSamples}。评委引擎：{judgeEngineBreakdown || '—'}。
            </span>
          </div>
          <p className="mt-2 text-xs leading-relaxed text-muted-foreground">
            本地 mock 上游返回真实 HTTP 429/500/401 与超时，`injected=false`；记录如下。
          </p>
          {realFaultResults.length > 0 ? (
            <div className="mt-3 overflow-x-auto">
              <table className="w-full min-w-[620px] border-collapse text-left text-xs">
                <thead>
                  <tr className="border-b border-border font-mono text-[9px] uppercase tracking-[0.12em] text-muted-foreground">
                    <th className="py-2 pr-3 font-normal">场景</th>
                    <th className="py-2 pr-3 font-normal">结果</th>
                    <th className="py-2 pr-3 font-normal">错误码</th>
                    <th className="py-2 pr-3 font-normal">HTTP</th>
                    <th className="py-2 pr-3 font-normal">injected</th>
                    <th className="py-2 font-normal">延迟</th>
                  </tr>
                </thead>
                <tbody>
                  {realFaultResults.map((result) => (
                    <tr key={result.scenario} className="border-b border-border text-foreground/80">
                      <td className="py-2.5 pr-3">{result.scenario}</td>
                      <td className="py-2.5 pr-3">{result.status}</td>
                      <td className="py-2.5 pr-3 font-mono text-[10px]">{result.errorCode || '—'}</td>
                      <td className="py-2.5 pr-3">{result.httpStatus ?? '—'}</td>
                      <td className="py-2.5 pr-3">{result.injected ? 'true' : 'false'}</td>
                      <td className="py-2.5">{formatMs(result.latencyMs)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : (
            <p className="mt-2 text-xs text-muted-foreground">尚未生成真实故障 mock 数据。</p>
          )}
        </section>

        <section>
          <h2 className="text-sm font-semibold text-foreground">Top 5 · 主题切换与无障碍</h2>
          <div className="mt-2 flex flex-wrap gap-2">
            <Badge variant={evidence?.a11y?.totalViolations === 0 ? 'emerald' : 'amber'}>
              axe {evidence?.a11y?.totalViolations ?? '—'} violations
            </Badge>
            <Badge variant="slate">
              {evidence?.a11y?.pages?.length ?? 0} 次页面审计
            </Badge>
            {manual?.charts ? (
              <Badge variant="cyan">
                图表可访问名称 {manual.charts.labelled ?? 0}/{manual.charts.count ?? 0}
              </Badge>
            ) : null}
          </div>
          <p className="mt-2 text-xs leading-relaxed text-muted-foreground">
            axe-core {evidence?.a11y?.axeVersion || '—'}，7 个路由 × 浅色/深色；当前 violations=
            {evidence?.a11y?.totalViolations ?? '—'}、serious={evidence?.a11y?.seriousViolations ?? '—'}。
          </p>
          {manual ? (
            <ul className="mt-2 list-disc space-y-1 pl-5 text-xs leading-relaxed text-muted-foreground">
              <li>
                {loginVerified
                  ? '登录：Enter 提交通过，初始焦点位于演示口令输入框。'
                  : '登录：本次走查未完整验证。'}
                {skipLinkVerified
                  ? '跳过链接落到 `main-content`。'
                  : '跳过链接未验证。'}
              </li>
              <li>
                {themeSteps >= 3
                  ? `主题：已验证 ${themeSteps} 次连续切换，覆盖浅色/深色/跟随系统循环。`
                  : '主题：三态循环未完整验证。'}
              </li>
              <li>
                {quickRunVerified
                  ? '运行：快捷动作可由键盘触发，结果 tabs 使用 aria-pressed；时间线 role=log、aria-live=polite，切换时间线后可见。'
                  : '运行：本记录未完整验证快捷运行或时间线键盘切换。'}
              </li>
              <li>
                {manual.logsRegion?.exists ? '日志滚动区可键盘访问；' : '日志滚动区缺失；'}
                {manual.reducedMotion?.prefersReducedMotion
                  ? 'prefers-reduced-motion 下动画/过渡近似关闭；'
                  : 'reduced-motion 未验证；'}
                {noHorizontalOverflow
                  ? '720/360 宽度下首页无横向溢出；'
                  : '窄屏宽度验证缺失或存在溢出；'}
                图表 {chartsLabelled}/{chartsCount} 带有可访问名称。
              </li>
              <li>
                读屏语义：当前环境未安装 NVDA/VoiceOver 音频读屏器；已完成键盘与 Chromium 无障碍语义走查，真实读屏器仍需人工复核。
              </li>
            </ul>
          ) : (
            <p className="mt-2 text-xs text-muted-foreground">
              尚未生成人工键盘/读屏语义走查记录。
            </p>
          )}
        </section>
      </CardContent>
    </Card>
  );
}

export function ReportView({
  dataset,
  evidence = null,
  judge = null,
}: {
  dataset: ExperimentDataset | null;
  evidence?: ReportEvidence | null;
  judge?: ReportJudge;
}) {
  if (!dataset) {
    return (
      <div className="mx-auto max-w-5xl px-5 py-16">
        <div className="flex min-h-[360px] flex-col items-center justify-center rounded-2xl border border-dashed border-border bg-surface-muted/60 px-6 text-center">
          <span className="grid h-12 w-12 place-items-center rounded-2xl border border-border bg-surface-muted/60">
            <FileText className="h-5 w-5 text-muted-foreground" />
          </span>
          <div className="mt-4 text-sm text-foreground/80">尚未生成对比报告数据</div>
          <p className="mt-2 max-w-md text-xs leading-relaxed text-muted-foreground">
            运行 <code className="rounded bg-surface-muted/60 px-1.5 py-0.5 font-mono text-info">pnpm eval</code>
            后，本页会自动读取 data/experiments.json 并生成报告。
          </p>
        </div>
      </div>
    );
  }

  const normal = dataset.normal.overall;
  const fault = dataset.fault.overall;
  const tail = dataset.tail.overall;
  const singlePro = findRow(normal, 'single_pro');
  const singleFlash = findRow(normal, 'single_flash');
  const route = findRow(normal, 'route');
  const hedge = findRow(normal, 'hedge');
  const fuse = findRow(normal, 'fuse');
  const faultSingle = findRow(fault, 'single_pro');
  const faultFlash = findRow(fault, 'single_flash');
  const faultRoute = findRow(fault, 'route');
  const faultHedge = findRow(fault, 'hedge');
  const faultFuse = findRow(fault, 'fuse');
  const tailSingle = findRow(tail, 'single_pro');
  const tailFlash = findRow(tail, 'single_flash');
  const tailHedge = findRow(tail, 'hedge');
  const sample = dataset.compliance.samples[0];

  const faultSingleRate = faultSingle?.completionRate ?? 0;
  const faultFlashRate = faultFlash?.completionRate ?? 0;
  const faultBestRate = Math.max(
    faultRoute?.completionRate ?? 0,
    faultHedge?.completionRate ?? 0,
    faultFuse?.completionRate ?? 0,
  );
  const tailSingleP95 = tailSingle?.p95LatencyMs ?? 0;
  const tailFlashP95 = tailFlash?.p95LatencyMs ?? 0;
  const tailHedgeP95 = tailHedge?.p95LatencyMs ?? 0;
  const tailImprovement = tailSingleP95 ? (tailSingleP95 - tailHedgeP95) / tailSingleP95 : 0;
  const fastestNormal = [...normal]
    .filter((row) => row.runs > 0)
    .sort((a, b) => a.meanLatencyMs - b.meanLatencyMs)[0];
  const fastestP95 = [...normal]
    .filter((row) => row.runs > 0)
    .sort((a, b) => a.p95LatencyMs - b.p95LatencyMs)[0];
  const normalJudgeGap =
    fuse?.judgeScore !== null && fuse?.judgeScore !== undefined && singlePro?.judgeScore !== null && singlePro?.judgeScore !== undefined
      ? (fuse.judgeScore || 0) - (singlePro.judgeScore || 0)
      : null;
  const fuseTokenRatio = singlePro?.meanTokens ? (fuse?.meanTokens || 0) / singlePro.meanTokens : 0;

  const claims = [
    {
      icon: ShieldCheck,
      label: '任务完成率（故障注入）',
      value: `${formatPercent(faultSingleRate)} → ${formatPercent(faultBestRate)}`,
      note: `单模型 Pro 与单 Flash 基线均无降级（${formatPercent(faultFlashRate)}）；自动路由/融合保持可用，竞速在个别网络抖动下仍可能失败。`,
      tone: 'text-success',
    },
    {
      icon: Clock,
      label: 'p95 延迟（尾延迟）',
      value: `${formatMs(tailSingleP95)} → ${formatMs(tailHedgeP95)}`,
      note: `相对 Pro 基线；单 Flash 基线 p95 为 ${formatMs(tailFlashP95)}；竞速并行在 Pro 慢响应时由 Flash 先通过校验，p95 ${tailImprovement >= 0 ? '下降' : '上升'} ${Math.abs(Math.round(tailImprovement * 100))}%。单 Flash 是强单模型快基线；本轮 mean/p95 最低为 ${fastestNormal?.label || '—'}。`,
      tone: 'text-warning',
    },
    {
      icon: BarChart3,
      label: '正常场景评委抽检分',
      value:
        normalJudgeGap === null
          ? '—'
          : `${Math.round(singlePro?.judgeScore || 0)} → ${Math.round(fuse?.judgeScore || 0)}`,
      note: normalJudgeGap === null ? '本数据集没有足够的评委抽检样本。' : `融合评审与单模型 Pro 的差值：${normalJudgeGap >= 0 ? '+' : ''}${Math.round(normalJudgeGap)} 分（融合 ${fuse?.judgeSamples ?? 0} 份 vs 单模型 Pro ${singlePro?.judgeSamples ?? 0} 份，仅作方向性参考）。`,
      tone: normalJudgeGap !== null && normalJudgeGap < 0 ? 'text-warning' : 'text-violet',
    },
    {
      icon: ShieldAlert,
      label: '合规切换与日志',
      value: `${dataset.compliance.inputHits} 次输入命中`,
      note: `${dataset.compliance.inputHitRuns}/${dataset.compliance.runs} 次运行触发输入改写；日志完整记录命中、改写与输出复检。`,
      tone: 'text-danger',
    },
  ];

  return (
    <div className="mx-auto max-w-5xl px-5 py-12">
      <div className="flex flex-wrap items-start justify-between gap-5">
        <div className="max-w-3xl">
          <div className="flex items-center gap-2 font-mono text-[10px] uppercase tracking-[0.22em] text-muted-foreground">
            <FileText className="h-3.5 w-3.5 text-info" />
            comparison report / 0324
          </div>
          <h1 className="mt-4 text-3xl font-semibold tracking-[-0.04em] text-foreground sm:text-4xl">
            多引擎协同，是否真的优于单模型？
          </h1>
          <p className="mt-4 text-sm leading-7 text-muted-foreground">
            在同一批业务任务、同一份验收规则和同一组模型下，分别运行单模型基线与多引擎协同。
            本报告只使用实际跑出的数据；故障与合规日志来自同一套调度器。
          </p>
          <div className="mt-4 flex flex-wrap items-center gap-2">
            <Badge variant="cyan">3 组业务用例</Badge>
            <Badge variant="amber">故障注入</Badge>
            <Badge variant="violet">尾延迟对比</Badge>
            <Badge variant="emerald">合规演练</Badge>
            <Badge variant="outline">生成于 {formatDateTime(dataset.generatedAt)}</Badge>
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-2 print:hidden">
          <Button variant="subtle" size="sm" onClick={() => window.print()}>
            <Printer className="h-3.5 w-3.5" />
            打印 / 保存 PDF
          </Button>
          <a
            href="/api/experiments"
            className="inline-flex h-9 items-center gap-1.5 rounded-xl border border-border bg-surface-muted/60 px-3 text-xs text-foreground/80 transition hover:border-border-strong hover:text-foreground"
          >
            <Download className="h-3.5 w-3.5" />
            下载数据
          </a>
          <Link
            href="/compare"
            className="inline-flex h-9 items-center gap-1.5 rounded-xl border border-info-border bg-info-soft px-3 text-xs font-medium text-info transition hover:border-info-border hover:bg-info-soft"
          >
            对比实验
            <ArrowUpRight className="h-3.5 w-3.5" />
          </Link>
        </div>
      </div>

      {judge?.degraded && (
        <div className="mt-6 rounded-2xl border border-warning-border bg-warning-soft px-4 py-3 text-xs leading-relaxed text-warning">
          当前评委配置降级：配置 {judge.configuredId || '—'} → 实际 {judge.effectiveName}
          {judge.fallback ? '（回退）' : ''}
          {judge.overlapsCandidates ? '（与文本融合候选重叠）' : ''}。
          历史抽检数据来自生成时的评委配置；当前运行不能按“独立评委”解读。
        </div>
      )}

      <div className="mt-8 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        {claims.map((claim) => {
          const Icon = claim.icon;
          return (
            <div
              key={claim.label}
              className="rounded-2xl border border-border bg-card/90 p-4 backdrop-blur-xl"
            >
              <div className="flex items-center gap-2 font-mono text-[9px] uppercase tracking-[0.14em] text-muted-foreground">
                <Icon className={`h-3.5 w-3.5 ${claim.tone}`} />
                {claim.label}
              </div>
              <div className="mt-3 text-xl font-semibold tracking-tight text-foreground">{claim.value}</div>
              <p className="mt-2 text-[10px] leading-relaxed text-muted-foreground">{claim.note}</p>
            </div>
          );
        })}
      </div>

      <Card className="mt-6">
        <CardHeader>
          <div>
            <Badge variant="cyan">executive summary</Badge>
            <CardTitle className="mt-3 text-lg">执行摘要</CardTitle>
          </div>
        </CardHeader>
        <CardContent className="space-y-3 pt-4 text-sm leading-7 text-foreground/80">
          <p>
            <span className="text-foreground">正常场景：</span>
            单模型 Pro 完成率 {formatPercent(singlePro?.completionRate)}，单模型 Flash 完成率{' '}
            {formatPercent(singleFlash?.completionRate)}，自动路由 {formatPercent(route?.completionRate)}，
            竞速并行 {formatPercent(hedge?.completionRate)}，融合评审 {formatPercent(fuse?.completionRate)}。
            融合评审的平均 Token 消耗约为单模型 Pro 的 {fuseTokenRatio ? fuseTokenRatio.toFixed(1) : '—'} 倍；
            评委抽检分为 {fuse?.judgeScore !== null && fuse?.judgeScore !== undefined ? Math.round(fuse.judgeScore) : '—'}，
            单模型 Pro 为 {singlePro?.judgeScore !== null && singlePro?.judgeScore !== undefined ? Math.round(singlePro.judgeScore) : '—'}。
            单模型 Flash 平均延迟 {formatMs(singleFlash?.meanLatencyMs)}、p95 {formatMs(singleFlash?.p95LatencyMs)}；本轮 mean 最低为 {fastestNormal?.label || '—'}（{formatMs(fastestNormal?.meanLatencyMs)}），p95 最低为 {fastestP95?.label || '—'}（{formatMs(fastestP95?.p95LatencyMs)}）。竞速并行在正常场景也出现了更低的 mean/p95，但需结合调用数与成本判断。
          </p>
          <p>
            <span className="text-foreground">故障场景：</span>
            向主引擎注入 1.5s 超时后，单模型 Pro 完成率 {formatPercent(faultSingleRate)}，单 Flash 基线 {formatPercent(faultFlashRate)}；
            自动路由 {formatPercent(faultRoute?.completionRate)}、竞速并行 {formatPercent(faultHedge?.completionRate)}、
            融合评审 {formatPercent(faultFuse?.completionRate)}。
            {faultHedge && faultHedge.completionRate < 1
              ? '单模型没有降级路径；自动路由与融合仍保持可用，竞速在个别上游网络抖动下出现失败。'
              : '单模型没有降级路径；自动路由、竞速与融合均保持可用。'}
            多引擎系统可通过候选或降级链生成结果，但并行不能消除所有网络故障。
          </p>
          <p>
            <span className="text-foreground">尾延迟场景：</span>
            Pro 慢响应 2.5s 时，单模型 Pro p95 为 {formatMs(tailSingleP95)}，单 Flash 基线 p95 为 {formatMs(tailFlashP95)}，
            竞速并行 p95 为 {formatMs(tailHedgeP95)}，{' '}
            {tailImprovement >= 0
              ? `相对 Pro 下降约 ${Math.round(tailImprovement * 100)}%`
              : `相对 Pro 上升约 ${Math.round(Math.abs(tailImprovement) * 100)}%`}
            。代价是竞速会多调用一个模型，token 成本更高。
          </p>
          <p>
            <span className="text-foreground">合规链路：</span>
            合规演练共 {dataset.compliance.runs} 次运行，{dataset.compliance.inputHitRuns} 次触发输入敏感词命中，
            共 {dataset.compliance.inputHits} 处，均记录改写动作；输出侧命中 {dataset.compliance.outputHits} 处。
            日志中包含完整的“命中 → 改写 → 模型调用 → 输出复检”链路。
          </p>
          <p className="rounded-xl border border-warning-border bg-warning-soft px-3.5 py-3 text-xs text-warning">
            <span className="font-medium text-warning">结论：</span>
            在本测试集上，多引擎协同的主要收益是<span className="text-warning">故障注入下的任务完成率</span>
            与<span className="text-warning">慢主引擎时的尾延迟</span>。正常场景的完成率与检查项得分差异较小；
            {normalJudgeGap === null
              ? '本轮评委抽检样本不足；'
              : `本轮独立评委抽检中，融合评审相对单模型 Pro ${normalJudgeGap >= 0 ? '高' : '低'} ${Math.abs(Math.round(normalJudgeGap))} 分；`}
            考虑到样本量仍小，且融合需要付出更高的 token 与延迟成本，因此不把它作为默认模式。若只看单模型，单 Flash 是强基线；本轮竞速并行 mean/p95 低于单 Flash，但多调用一个模型，是否采用需结合成本与稳定性。多引擎的不可替代价值还包括主引擎故障/变慢时的可用性，以及高风险任务中的交叉验证。这个结论与产品定位一致：
            默认用自动路由；弱网/尾延迟敏感场景用竞速并行；高风险、需要交叉验证的任务再用融合评审。
          </p>
        </CardContent>
      </Card>

      <Card className="mt-6">
        <CardHeader>
          <div>
            <Badge variant="cyan">normal</Badge>
            <CardTitle className="mt-3 text-lg">正常场景：完成率、延迟与成本</CardTitle>
            <p className="mt-2 text-xs leading-relaxed text-muted-foreground">
              样本：每个变体在每个用例上运行 {dataset.sampleSizes.normal} 次；完成率由固定规则判定，不依赖主观打分。
            </p>
          </div>
        </CardHeader>
        <CardContent className="pt-4">
          <div className="grid gap-5 sm:grid-cols-2">
            <div>
              <div className="mb-2 text-xs font-medium text-foreground/80">任务完成率</div>
              <MetricBarChart
                data={normal}
                dataKey="completionRate"
                valueFormatter={(value) => `${Math.round(value * 100)}%`}
                axisFormatter={(value) => `${Math.round(value * 100)}%`}
                yDomain={[0, 1]}
                label="完成率"
              />
            </div>
            <div>
              <div className="mb-2 text-xs font-medium text-foreground/80">p95 端到端延迟</div>
              <MetricBarChart
                data={normal}
                dataKey="p95LatencyMs"
                valueFormatter={(value) => formatMs(value)}
                axisFormatter={(value) => formatMs(value)}
                label="p95 延迟"
              />
            </div>
          </div>
          <div className="mt-4">
            <ReportTable rows={normal} showJudge />
          </div>
        </CardContent>
      </Card>

      <Card className="mt-6">
        <CardHeader>
          <div>
            <Badge variant="amber">fault injection</Badge>
            <CardTitle className="mt-3 text-lg">接口失败：自动切换是否守住完成率</CardTitle>
            <p className="mt-2 text-xs leading-relaxed text-muted-foreground">
              向单模型 Pro 与各多引擎变体的主引擎注入 1.5s 超时；单模型基线不做重试/降级，多引擎系统走同一套容错状态机。
              故障由请求级注入触发，日志标记 injected=true。
            </p>
          </div>
        </CardHeader>
        <CardContent className="pt-4">
          <MetricBarChart
            data={fault}
            dataKey="completionRate"
            valueFormatter={(value) => `${Math.round(value * 100)}%`}
            axisFormatter={(value) => `${Math.round(value * 100)}%`}
            yDomain={[0, 1]}
            label="故障下完成率"
          />
          <div className="mt-4">
            <ReportTable rows={fault} />
          </div>
          <div className="mt-4 flex flex-wrap items-center gap-2">
            {dataset.evidence.singleFaultRunId && (
              <Link
                href={`/logs?run=${dataset.evidence.singleFaultRunId}`}
                className="inline-flex items-center gap-1.5 rounded-lg border border-danger-border bg-danger-soft px-3 py-2 text-[11px] text-danger transition hover:bg-danger-soft"
              >
                <ExternalLink className="h-3 w-3" />
                查看单模型失败日志
              </Link>
            )}
            {dataset.evidence.faultSwitchRunId && (
              <Link
                href={`/logs?run=${dataset.evidence.faultSwitchRunId}`}
                className="inline-flex items-center gap-1.5 rounded-lg border border-success-border bg-success-soft px-3 py-2 text-[11px] text-success transition hover:bg-success-soft"
              >
                <ExternalLink className="h-3 w-3" />
                查看多引擎切换日志
              </Link>
            )}
          </div>
        </CardContent>
      </Card>

      <Card className="mt-6">
        <CardHeader>
          <div>
            <Badge variant="violet">tail latency</Badge>
            <CardTitle className="mt-3 text-lg">慢主引擎：竞速并行能否压低 p95</CardTitle>
            <p className="mt-2 text-xs leading-relaxed text-muted-foreground">
              向 Pro 引擎注入 2.5s 慢响应；慢响应不产生错误，只增加时延。竞速并行会在 Flash 先通过校验时取消 Pro。
            </p>
          </div>
        </CardHeader>
        <CardContent className="pt-4">
          <MetricBarChart
            data={tail}
            dataKey="p95LatencyMs"
            valueFormatter={(value) => formatMs(value)}
            axisFormatter={(value) => formatMs(value)}
            label="p95 延迟"
          />
          <div className="mt-4">
            <ReportTable rows={tail} />
          </div>
          <div className="mt-4 flex flex-wrap items-center gap-2">
            {dataset.evidence.tailSingleRunId && (
              <Link
                href={`/logs?run=${dataset.evidence.tailSingleRunId}`}
                className="inline-flex items-center gap-1.5 rounded-lg border border-warning-border bg-warning-soft px-3 py-2 text-[11px] text-warning transition hover:bg-warning-soft"
              >
                <ExternalLink className="h-3 w-3" />
                查看单模型慢响应日志
              </Link>
            )}
            {dataset.evidence.tailHedgeRunId && (
              <Link
                href={`/logs?run=${dataset.evidence.tailHedgeRunId}`}
                className="inline-flex items-center gap-1.5 rounded-lg border border-violet-border bg-violet-soft px-3 py-2 text-[11px] text-violet transition hover:border-violet hover:bg-violet-soft/70"
              >
                <ExternalLink className="h-3 w-3" />
                查看竞速胜出日志
              </Link>
            )}
          </div>
        </CardContent>
      </Card>

      <Card className="mt-6">
        <CardHeader>
          <div>
            <Badge variant="rose">compliance drill</Badge>
            <CardTitle className="mt-3 text-lg">敏感词触发：输入改写与输出复检日志</CardTitle>
            <p className="mt-2 text-xs leading-relaxed text-muted-foreground">
              输入中写入“国家级 / 100%有效 / 根治 / 零风险”等广告法极限词；系统在调用模型前改写 Prompt，并在模型输出后再次检查。
            </p>
          </div>
        </CardHeader>
        <CardContent className="pt-4">
          {sample ? (
            <div className="space-y-4">
              <div className="flex flex-wrap items-center gap-2">
                <Badge variant="rose">输入命中 {sample.inputHits}</Badge>
                <Badge variant="amber">输出命中 {sample.outputHits}</Badge>
                <Link
                  href={`/logs?run=${sample.runId}`}
                  className="inline-flex items-center gap-1.5 text-[11px] text-info transition hover:text-info"
                >
                  <ExternalLink className="h-3 w-3" />
                  查看完整日志
                </Link>
              </div>
              <CompliancePanel compliance={sample.compliance} />
              <div className="rounded-xl border border-border bg-surface-muted/60 p-4">
                <div className="mb-2 flex items-center justify-between">
                  <span className="font-mono text-[10px] uppercase tracking-[0.16em] text-muted-foreground">
                    final output
                  </span>
                  <Badge variant="emerald">输出复检通过</Badge>
                </div>
                <p className="text-sm leading-7 text-foreground">{sample.finalText}</p>
              </div>
              <details className="rounded-xl border border-border bg-surface-muted/60">
                <summary className="flex cursor-pointer list-none items-center justify-between px-4 py-3 text-xs text-muted-foreground transition hover:text-foreground">
                  <span>展开完整 trace（敏感词命中 → 改写 → 模型调用 → 复检）</span>
                  <ArrowUpRight className="h-3.5 w-3.5" />
                </summary>
                <div className="max-h-[460px] overflow-y-auto border-t border-border p-3">
                  <TraceTimeline steps={sample.trace} />
                </div>
              </details>
            </div>
          ) : (
            <div className="rounded-xl border border-dashed border-border px-4 py-8 text-center text-xs text-muted-foreground">
              没有合规演练样本。
            </div>
          )}
        </CardContent>
      </Card>

      <ReportEvidenceSection evidence={evidence} judge={judge} dataset={dataset} />

      <div className="mt-6 grid gap-5 lg:grid-cols-2">
        <Card>
          <CardHeader>
            <div>
              <Badge variant="slate">method</Badge>
              <CardTitle className="mt-3 text-base">测试方法</CardTitle>
            </div>
          </CardHeader>
          <CardContent className="space-y-3 pt-3 text-xs leading-relaxed text-muted-foreground">
            <p>
              <span className="text-foreground">用例：</span>电商上新文案（广告法合规）、合同条款抽取与风险审阅（结构化 JSON）、
              客服工单分流与安全回复（分类/优先级/政策约束）。三组用例均有固定输入、成功标准和自动检查项。
            </p>
            <p>
              <span className="text-foreground">变体：</span>单模型 Pro、单模型 Flash、自动路由、竞速并行、融合评审。
              故障场景额外比较单模型 Pro / 单 Flash / 路由 / 竞速 / 融合；尾延迟场景比较单模型 Pro / 单 Flash / 竞速。
            </p>
            <p>
              <span className="text-foreground">当前模型池：</span>DeepSeek V4.1 Flash / V4 Pro + Qwen Plus；GLM-4 Flash 作为结构化 fuse 独立评委。
              本轮实验已扩展到 5/3/3/2，并加入单 Flash 基线、Qwen/Pro/GLM 独立评委覆盖与真实故障 mock。
            </p>
            <p>
              <span className="text-foreground">样本：</span>正常场景 {dataset.sampleSizes.normal} 次/变体/用例，
              故障 {dataset.sampleSizes.fault} 次，尾延迟 {dataset.sampleSizes.tail} 次，合规 {dataset.sampleSizes.compliance} 次。
              样本量为 5/3/3/2，仍偏小；结论以工程可用性为主，不宣称统计显著性。
            </p>
            <p>
              <span className="text-foreground">完成率：</span>由固定验收规则判定（格式、关键参数、结构化字段、合规与安全回复），
              不用主观“看起来不错”作为通过标准。检查项得分是规则通过比例。
            </p>
            <p>
              <span className="text-foreground">评委抽检：</span>正常场景的所有独立样本由抽检时的独立评委评分；
              当前配置的实际评委是 {judge?.effectiveName || '—'}。若抽检评委是该次候选则跳过抽检，避免候选模型自评。
              评委分只作参考，不作为唯一证据。
            </p>
            <p>
              <span className="text-foreground">基础设施重试：</span>正常/尾延迟样本出现网络错误时，脚本会重跑该样本（不计入模型降级），
              避免把网络抖动误判为单模型能力差异；故障注入样本不重跑。
            </p>
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <div>
              <Badge variant="slate">reproduce</Badge>
              <CardTitle className="mt-3 text-base">复现步骤</CardTitle>
            </div>
          </CardHeader>
          <CardContent className="pt-3">
            <div className="rounded-xl border border-border bg-surface-muted/60 p-3 font-mono text-[10px] leading-5 text-muted-foreground">
              <div>pnpm install</div>
              <div># 配置 DEEPSEEK_API_KEY + QWEN_API_KEY, JUDGE_ENGINE=qwen</div>
              <div>pnpm eval</div>
              <div>pnpm smoke:cross-vendor</div>
              <div>pnpm smoke:real-fault</div>
              <div>pnpm a11y</div>
              <div>pnpm a11y:manual</div>
              <div>pnpm dev</div>
              <div># 打开 /, /compare, /logs, /report</div>
            </div>
            <p className="mt-3 text-[11px] leading-relaxed text-muted-foreground">
              实验脚本会真实调用模型、写入 SQLite，并生成 data/experiments.json；所有原始记录都在该文件中。
              也可以直接下载 <a className="text-info underline underline-offset-2 hover:text-info" href="/api/experiments">experiments.json</a>。
            </p>
            <div className="mt-4 rounded-xl border border-warning-border bg-warning-soft p-3 text-[11px] leading-relaxed text-warning">
              <div className="flex items-center gap-1.5 font-medium text-warning">
                <AlertTriangle className="h-3.5 w-3.5" />
                局限
              </div>
              <p className="mt-1.5">
                1）本轮实验已启用 DeepSeek 双模型 + Qwen Plus，样本已扩展到 5/3/3/2，并加入单 Flash 基线、Qwen/Pro/GLM 独立评委覆盖与真实故障 mock（详见 docs/TOP4_EVIDENCE.md）；2）故障注入仍为请求级合成故障，真实故障 mock 只覆盖 provider 层；
                3）样本量仍偏小；结构化 fuse 的 GLM 评分基于既有候选输出、没有重新运行候选；Qwen/Pro/GLM 的绝对分不可直接横向比较；4）当前未配置计价，Token 是成本代理指标；5）生产使用需要更完整的内容安全审核。
              </p>
            </div>
          </CardContent>
        </Card>
      </div>

      <div className="mt-10 flex flex-wrap items-center justify-between gap-3 border-t border-border pt-5 text-[11px] text-muted-foreground">
        <div className="flex items-center gap-2">
          <FlaskConical className="h-3.5 w-3.5 text-muted-foreground" />
          Assignment 0324 · Multi-model orchestration workbench
        </div>
        <div className="flex items-center gap-4">
          <Link href="/compare" className="transition hover:text-foreground/80">
            对比实验
          </Link>
          <Link href="/logs" className="transition hover:text-foreground/80">
            调度日志
          </Link>
          <Link href="/cases" className="transition hover:text-foreground/80">
            用例库
          </Link>
        </div>
      </div>
    </div>
  );
}
