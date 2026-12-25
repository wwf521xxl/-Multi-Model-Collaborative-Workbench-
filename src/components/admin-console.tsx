'use client';

import { useState } from 'react';
import Link from 'next/link';
import {
  Activity,
  AlertTriangle,
  CircleCheck,
  CircleSlash2,
  Database,
  FlaskConical,
  RefreshCw,
  RotateCcw,
  ServerCog,
  ShieldAlert,
  ShieldCheck,
  SlidersHorizontal,
  Zap,
} from 'lucide-react';
import { toast } from 'sonner';
import { EngineCards } from '@/components/engine-cards';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { formatDateTime, formatMs, formatPercent, formatTokens } from '@/lib/format';
import type { CircuitSnapshot } from '@/lib/circuit';
import type { EnginePublic, WorkbenchStats } from '@/lib/types';

export interface AdminRuntime {
  databasePath: string;
  judgeEngine: string;
  reasoningEffort: string;
  maxInputChars: number;
  circuitFailureThreshold: number;
  circuitOpenMs: number;
}

export interface AdminComplianceLexicon {
  adExtreme: string[];
  prohibitedCount: number;
  piiRules: string[];
  injectionPatterns: number;
}

export interface AdminExperimentSummary {
  generatedAt: string;
  normal: number;
  fault: number;
  tail: number;
  compliance: number;
}

const circuitBadge: Record<CircuitSnapshot['status'], 'emerald' | 'amber' | 'rose'> = {
  closed: 'emerald',
  half_open: 'amber',
  open: 'rose',
};

const circuitLabel: Record<CircuitSnapshot['status'], string> = {
  closed: '关闭',
  half_open: '半开探测',
  open: '开启',
};

export function AdminConsole({
  engines,
  initialCircuits,
  stats,
  lexicon,
  runtime,
  experiments,
}: {
  engines: EnginePublic[];
  initialCircuits: CircuitSnapshot[];
  stats: WorkbenchStats;
  lexicon: AdminComplianceLexicon;
  runtime: AdminRuntime;
  experiments: AdminExperimentSummary | null;
}) {
  const [circuits, setCircuits] = useState(initialCircuits);
  const [resetting, setResetting] = useState<string | null>(null);

  async function reset(engineId?: string) {
    setResetting(engineId || 'all');
    try {
      const response = await fetch('/api/admin/reset', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(engineId ? { engineId } : {}),
      });
      if (!response.ok) throw new Error(`HTTP ${response.status}`);
      const data = (await response.json()) as { circuits?: CircuitSnapshot[] };
      if (data.circuits) setCircuits(data.circuits);
      toast.success(engineId ? `已重置 ${engineId} 熔断器` : '已重置全部熔断器');
    } catch (error) {
      toast.error(`重置失败：${error instanceof Error ? error.message : String(error)}`);
    } finally {
      setResetting(null);
    }
  }

  const engineName = (id: string) => engines.find((engine) => engine.id === id)?.shortName || id;

  return (
    <div className="mx-auto max-w-7xl px-5 py-12">
      <div className="flex flex-wrap items-start justify-between gap-5">
        <div className="max-w-3xl">
          <div className="flex items-center gap-2 font-mono text-[10px] uppercase tracking-[0.22em] text-muted-foreground">
            <SlidersHorizontal className="h-3.5 w-3.5 text-info/80" />
            control room / runtime
          </div>
          <h1 className="mt-4 text-3xl font-semibold tracking-[-0.035em] text-foreground sm:text-4xl">
            运行管理
          </h1>
          <p className="mt-4 text-sm leading-7 text-muted-foreground">
            查看模型接入、熔断器状态、合规词表与运行参数。演示环境不启用管理员鉴权；生产部署前请加鉴权与审计。
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <Link
            href="/logs"
            className="inline-flex h-9 items-center gap-1.5 rounded-xl border border-border bg-surface-muted/60 px-3 text-xs text-foreground/80 transition hover:border-border-strong hover:text-foreground"
          >
            调度日志
          </Link>
          <Link
            href="/report"
            className="inline-flex h-9 items-center gap-1.5 rounded-xl border border-border bg-surface-muted/60 px-3 text-xs text-foreground/80 transition hover:border-border-strong hover:text-foreground"
          >
            对比报告
          </Link>
        </div>
      </div>

      <div className="mt-6 flex flex-wrap items-center gap-2">
        <Badge variant="cyan">累计运行 {stats.totalRuns}</Badge>
        <Badge variant="emerald">完成率 {formatPercent(stats.successRate)}</Badge>
        <Badge variant="amber">容灾切换 {stats.failoverRuns}</Badge>
        <Badge variant="rose">合规命中 {stats.complianceHits}</Badge>
        <Badge variant="outline">Tokens {formatTokens(stats.totalTokens)}</Badge>
      </div>

      <div className="mt-8 grid gap-5 lg:grid-cols-12">
        <div className="space-y-5 lg:col-span-7">
          <Card>
            <CardHeader>
              <div>
                <Badge variant="cyan">engines</Badge>
                <CardTitle className="mt-3 text-base">模型接入</CardTitle>
                <CardDescription>
                  当前演示环境接入 DeepSeek V4.1 Flash + V4 Pro 与 Qwen Plus；GLM 适配器已内置，配置 Key 后会自动启用。
                </CardDescription>
              </div>
            </CardHeader>
            <CardContent className="pt-4">
              <EngineCards engines={engines} showUnconfigured />
              <div className="mt-3 rounded-xl border border-border bg-surface-muted/60 px-3.5 py-2.5 font-mono text-[10px] leading-5 text-muted-foreground">
                DEEPSEEK_API_KEY / QWEN_API_KEY / ZHIPU_API_KEY · all OpenAI-compatible
              </div>
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <div>
                <Badge variant="amber">circuit breakers</Badge>
                <CardTitle className="mt-3 text-base">熔断器状态</CardTitle>
                <CardDescription>
                  连续失败达到阈值后打开，冷却后半开探测。故障注入不会计入熔断；真实上游错误会计入。
                </CardDescription>
              </div>
              <Button
                variant="subtle"
                size="sm"
                onClick={() => void reset()}
                disabled={resetting !== null}
              >
                <RotateCcw className={resetting === 'all' ? 'h-3.5 w-3.5 animate-spin' : 'h-3.5 w-3.5'} />
                重置全部
              </Button>
            </CardHeader>
            <CardContent className="pt-4">
              <div className="overflow-x-auto">
                <table className="w-full min-w-[620px] border-collapse text-left text-xs">
                  <thead>
                    <tr className="border-b border-border font-mono text-[9px] uppercase tracking-[0.12em] text-muted-foreground">
                      <th className="py-2 pr-3 font-normal">引擎</th>
                      <th className="py-2 pr-3 font-normal">状态</th>
                      <th className="py-2 pr-3 font-normal">连续失败</th>
                      <th className="py-2 pr-3 font-normal">冷却剩余</th>
                      <th className="py-2 pr-3 font-normal">最近错误</th>
                      <th className="py-2 font-normal" />
                    </tr>
                  </thead>
                  <tbody>
                    {circuits.map((circuit) => (
                      <tr key={circuit.engineId} className="border-b border-border text-foreground/80">
                        <td className="py-2.5 pr-3">
                          {engineName(circuit.engineId)}
                          <span className="ml-2 font-mono text-[9px] text-muted-foreground/80">{circuit.engineId}</span>
                        </td>
                        <td className="py-2.5 pr-3">
                          <Badge variant={circuitBadge[circuit.status]}>{circuitLabel[circuit.status]}</Badge>
                        </td>
                        <td className="py-2.5 pr-3 font-mono text-[10px] text-muted-foreground">{circuit.failures}</td>
                        <td className="py-2.5 pr-3 font-mono text-[10px] text-muted-foreground">
                          {circuit.retryAfterMs > 0 ? formatMs(circuit.retryAfterMs) : '—'}
                        </td>
                        <td className="py-2.5 pr-3 font-mono text-[10px] text-muted-foreground">
                          {circuit.lastError || '—'}
                        </td>
                        <td className="py-2.5 text-right">
                          <button
                            type="button"
                            onClick={() => void reset(circuit.engineId)}
                            disabled={resetting !== null}
                            className="inline-flex items-center gap-1 rounded-lg border border-border px-2 py-1 text-[10px] text-muted-foreground transition hover:border-border-strong hover:text-foreground disabled:opacity-40"
                          >
                            <RefreshCw className="h-3 w-3" />
                            重置
                          </button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              <p className="mt-3 font-mono text-[9px] text-muted-foreground/80">
                threshold {runtime.circuitFailureThreshold} · open {runtime.circuitOpenMs}ms · last failure {' '}
                {circuits.find((item) => item.lastFailureAt)?.lastFailureAt
                  ? formatDateTime(
                      new Date(
                        Math.max(...circuits.map((item) => item.lastFailureAt || 0)),
                      ).toISOString(),
                    )
                  : '—'}
              </p>
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <div>
                <Badge variant="rose">compliance</Badge>
                <CardTitle className="mt-3 text-base">内容合规词表</CardTitle>
                <CardDescription>
                  演示词表：广告法极限词、高危词、PII 规则与提示词注入模式。生产环境建议接入云内容安全 API。
                </CardDescription>
              </div>
            </CardHeader>
            <CardContent className="pt-4">
              <div className="grid gap-3 sm:grid-cols-3">
                <div className="rounded-xl border border-border bg-surface-muted/60 p-3">
                  <div className="font-mono text-[9px] uppercase tracking-[0.14em] text-muted-foreground">ad extreme</div>
                  <div className="mt-1 text-2xl font-semibold text-warning">{lexicon.adExtreme.length}</div>
                  <div className="mt-1 text-[10px] text-muted-foreground">广告法极限词</div>
                </div>
                <div className="rounded-xl border border-border bg-surface-muted/60 p-3">
                  <div className="font-mono text-[9px] uppercase tracking-[0.14em] text-muted-foreground">prohibited</div>
                  <div className="mt-1 text-2xl font-semibold text-danger">{lexicon.prohibitedCount}</div>
                  <div className="mt-1 text-[10px] text-muted-foreground">高危词条</div>
                </div>
                <div className="rounded-xl border border-border bg-surface-muted/60 p-3">
                  <div className="font-mono text-[9px] uppercase tracking-[0.14em] text-muted-foreground">pii + injection</div>
                  <div className="mt-1 text-2xl font-semibold text-info">
                    {lexicon.piiRules.length}
                    <span className="mx-1 text-base text-muted-foreground/80">/</span>
                    {lexicon.injectionPatterns}
                  </div>
                  <div className="mt-1 text-[10px] text-muted-foreground">PII 规则 / 注入模式</div>
                </div>
              </div>
              <div className="mt-4">
                <div className="mb-2 flex items-center gap-1.5 font-mono text-[9px] uppercase tracking-[0.14em] text-muted-foreground">
                  <ShieldAlert className="h-3 w-3" />
                  ad extreme terms
                </div>
                <div className="flex flex-wrap gap-1.5">
                  {lexicon.adExtreme.map((term) => (
                    <span
                      key={term}
                      className="rounded-md border border-warning-border bg-warning-soft px-1.5 py-0.5 font-mono text-[10px] text-warning/80"
                    >
                      {term}
                    </span>
                  ))}
                </div>
              </div>
            </CardContent>
          </Card>
        </div>

        <div className="space-y-5 lg:col-span-5">
          <Card>
            <CardHeader>
              <div>
                <Badge variant="slate">runtime</Badge>
                <CardTitle className="mt-3 text-base">运行参数</CardTitle>
                <CardDescription>来自环境变量与当前进程；修改后需重启服务。</CardDescription>
              </div>
            </CardHeader>
            <CardContent className="space-y-2 pt-4">
              {[
                { label: 'DATABASE_PATH', value: runtime.databasePath, icon: Database },
                { label: 'JUDGE_ENGINE', value: runtime.judgeEngine, icon: ServerCog },
                { label: 'REASONING_EFFORT', value: runtime.reasoningEffort, icon: Zap },
                { label: 'MAX_INPUT_CHARS', value: String(runtime.maxInputChars), icon: SlidersHorizontal },
                {
                  label: 'CIRCUIT_THRESHOLD / OPEN',
                  value: `${runtime.circuitFailureThreshold} / ${runtime.circuitOpenMs}ms`,
                  icon: ShieldCheck,
                },
              ].map((item) => (
                <div
                  key={item.label}
                  className="flex items-center justify-between gap-3 rounded-lg border border-border bg-surface-muted/60 px-3 py-2"
                >
                  <span className="inline-flex items-center gap-2 font-mono text-[9px] uppercase tracking-[0.12em] text-muted-foreground">
                    <item.icon className="h-3 w-3" />
                    {item.label}
                  </span>
                  <span className="truncate font-mono text-[10px] text-foreground/80">{item.value}</span>
                </div>
              ))}
              <div className="rounded-lg border border-warning-border bg-warning-soft px-3 py-2.5 text-[10px] leading-relaxed text-warning/70">
                <AlertTriangle className="mr-1 inline h-3 w-3 text-warning" />
                当前为公开演示配置，未启用管理鉴权；上线前请加管理员登录、限流与密钥轮换。
              </div>
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <div>
                <Badge variant="violet">experiments</Badge>
                <CardTitle className="mt-3 text-base">对比实验数据</CardTitle>
                <CardDescription>报告与对比页读取 data/experiments.json。</CardDescription>
              </div>
            </CardHeader>
            <CardContent className="pt-4">
              {experiments ? (
                <div className="space-y-3">
                  <div className="flex items-center gap-2 text-xs text-foreground/80">
                    <CircleCheck className="h-4 w-4 text-success" />
                    数据已生成
                  </div>
                  <div className="font-mono text-[10px] text-muted-foreground">
                    {formatDateTime(experiments.generatedAt)}
                  </div>
                  <div className="grid grid-cols-2 gap-2">
                    {[
                      { label: '正常 / 变体', value: experiments.normal },
                      { label: '故障 / 变体', value: experiments.fault },
                      { label: '尾延迟 / 变体', value: experiments.tail },
                      { label: '合规 / 次', value: experiments.compliance },
                    ].map((item) => (
                      <div key={item.label} className="rounded-lg border border-border bg-surface-muted/60 px-3 py-2">
                        <div className="font-mono text-[9px] uppercase tracking-[0.12em] text-muted-foreground">
                          {item.label}
                        </div>
                        <div className="mt-1 text-lg font-semibold text-foreground">{item.value}</div>
                      </div>
                    ))}
                  </div>
                  <div className="flex flex-wrap gap-2">
                    <Link href="/compare" className="text-[11px] text-info hover:text-info">
                      对比实验
                    </Link>
                    <Link href="/report" className="text-[11px] text-info hover:text-info">
                      对比报告
                    </Link>
                    <a href="/api/experiments" className="text-[11px] text-info hover:text-info">
                      下载 JSON
                    </a>
                  </div>
                </div>
              ) : (
                <div className="rounded-xl border border-dashed border-border px-4 py-6 text-center">
                  <CircleSlash2 className="mx-auto h-5 w-5 text-muted-foreground/80" />
                  <div className="mt-2 text-xs text-muted-foreground">尚未生成实验数据</div>
                  <div className="mt-1 font-mono text-[10px] text-muted-foreground/80">pnpm eval</div>
                </div>
              )}
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <div>
                <Badge variant="emerald">health</Badge>
                <CardTitle className="mt-3 text-base">服务健康</CardTitle>
              </div>
            </CardHeader>
            <CardContent className="space-y-2 pt-4 text-[11px] text-muted-foreground">
              <div className="flex items-center justify-between">
                <span>API 健康检查</span>
                <a href="/api/health" className="font-mono text-info hover:text-info">
                  /api/health
                </a>
              </div>
              <div className="flex items-center justify-between">
                <span>最近运行</span>
                <span className="font-mono text-muted-foreground">{formatDateTime(stats.lastRunAt)}</span>
              </div>
              <div className="flex items-center justify-between">
                <span>实验用例</span>
                <span className="inline-flex items-center gap-1.5 text-muted-foreground">
                  <FlaskConical className="h-3 w-3" />
                  3 组业务 + 合规演练
                </span>
              </div>
              <div className="flex items-center justify-between">
                <span>运行模式</span>
                <span className="inline-flex items-center gap-1.5 text-muted-foreground">
                  <Activity className="h-3 w-3" />
                  route / hedge / fuse / single
                </span>
              </div>
            </CardContent>
          </Card>
        </div>
      </div>
    </div>
  );
}
