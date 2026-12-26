'use client';
/* eslint-disable react-hooks/set-state-in-effect */

import { useCallback, useEffect, useRef, useState } from 'react';
import { useSearchParams } from 'next/navigation';
import {
  AlertTriangle,
  ArrowRight,
  Download,
  Loader2,
  RefreshCw,
  Search,
  ScrollText,
  ShieldCheck,
  XCircle,
} from 'lucide-react';
import { ResultPanel } from '@/components/result-panel';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Select } from '@/components/ui/select';
import { Skeleton } from '@/components/ui/skeleton';
import {
  FAULT_LABELS,
  SCENARIO_LABELS,
  formatDateTime,
  formatMs,
  formatTokens,
  modeLabel,
  statusLabel,
} from '@/lib/format';
import { createLatestRequest, type LatestRequestController } from '@/lib/latest-request';
import { cn } from '@/lib/utils';
import type {
  EnginePublic,
  FaultType,
  RunResult,
  RunSummary,
  WorkbenchStats,
} from '@/lib/types';

function parseFault(summary: RunSummary): { type: FaultType; engineId?: string } | null {
  if (!summary.fault) return null;
  try {
    const parsed = JSON.parse(summary.fault) as { type?: FaultType; engineId?: string };
    if (!parsed.type || parsed.type === 'none') return null;
    return { type: parsed.type, engineId: parsed.engineId };
  } catch {
    return null;
  }
}

function statusBadgeVariant(status: string): 'emerald' | 'amber' | 'rose' | 'slate' {
  if (status === 'success') return 'emerald';
  if (status === 'blocked') return 'rose';
  if (status === 'failed') return 'amber';
  return 'slate';
}

function winnerText(engines: EnginePublic[], winner: string | null | undefined): string {
  if (!winner) return '—';
  if (winner === 'fuse(merge)') return '融合合并';
  const fused = winner.match(/^fuse\((.+)\)$/);
  if (fused) {
    return `融合 · ${engines.find((engine) => engine.id === fused[1])?.shortName || fused[1]}`;
  }
  return engines.find((engine) => engine.id === winner)?.shortName || winner;
}

export function LogsExplorer({
  engines,
  cases,
  initialStats,
}: {
  engines: EnginePublic[];
  cases: Array<{ id: string; name: string }>;
  initialStats: WorkbenchStats;
}) {
  const searchParams = useSearchParams();
  const queryRun = searchParams.get('run');
  const [runs, setRuns] = useState<RunSummary[]>([]);
  const [total, setTotal] = useState(0);
  const [page, setPage] = useState(0);
  const pageSize = 100;
  const [selectedId, setSelectedId] = useState<string | null>(queryRun);
  const [detail, setDetail] = useState<RunResult | null>(null);
  const [detailLoading, setDetailLoading] = useState(false);
  const [detailError, setDetailError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [stats, setStats] = useState<WorkbenchStats>(initialStats);
  const [caseFilter, setCaseFilter] = useState('all');
  const [modeFilter, setModeFilter] = useState('all');
  const [statusFilter, setStatusFilter] = useState('all');
  const [scenarioFilter, setScenarioFilter] = useState('all');
  const [search, setSearch] = useState('');
  const runsRequest = useRef<LatestRequestController | null>(null);

  const loadStats = useCallback(async () => {
    try {
      const response = await fetch('/api/stats', { cache: 'no-store' });
      if (!response.ok) return;
      const data = (await response.json()) as { stats?: WorkbenchStats };
      if (data.stats) setStats(data.stats);
    } catch {
      // Stats are supplemental.
    }
  }, []);

  const loadRuns = useCallback(async () => {
    if (!runsRequest.current) runsRequest.current = createLatestRequest();
    const request = runsRequest.current.begin();
    setLoading(true);
    setError(null);
    try {
      const params = new URLSearchParams({
        limit: String(pageSize),
        offset: String(page * pageSize),
      });
      if (caseFilter !== 'all') params.set('caseId', caseFilter);
      if (modeFilter !== 'all') params.set('mode', modeFilter);
      if (statusFilter !== 'all') params.set('status', statusFilter);
      if (scenarioFilter !== 'all') params.set('scenario', scenarioFilter);
      if (search.trim()) params.set('search', search.trim());
      const response = await fetch(`/api/runs?${params.toString()}`, {
        cache: 'no-store',
        signal: request.signal,
      });
      if (!response.ok) throw new Error(`加载日志失败（HTTP ${response.status}）`);
      const data = (await response.json()) as { runs?: RunSummary[]; total?: number };
      if (!request.isCurrent()) return;
      setRuns(data.runs || []);
      setTotal(data.total ?? (data.runs?.length || 0));
    } catch (caught) {
      if (!request.isCurrent() || request.signal.aborted) return;
      setError(caught instanceof Error ? caught.message : String(caught));
    } finally {
      if (request.isCurrent()) setLoading(false);
    }
  }, [caseFilter, modeFilter, statusFilter, scenarioFilter, search, page, pageSize]);

  useEffect(() => {
    const timer = setTimeout(() => void loadRuns(), search.trim() ? 250 : 0);
    return () => clearTimeout(timer);
  }, [loadRuns, search]);

  useEffect(() => {
    return () => runsRequest.current?.cancel();
  }, []);

  useEffect(() => {
    void loadStats();
  }, [loadStats]);

  useEffect(() => {
    if (queryRun) {
      if (selectedId !== queryRun) setSelectedId(queryRun);
      return;
    }
    if (!selectedId && runs.length > 0) setSelectedId(runs[0].id);
  }, [queryRun, runs, selectedId]);

  useEffect(() => {
    if (!selectedId) {
      setDetail(null);
      return;
    }
    let cancelled = false;
    setDetailLoading(true);
    setDetailError(null);
    fetch(`/api/runs/${encodeURIComponent(selectedId)}`, { cache: 'no-store' })
      .then(async (response) => {
        if (!response.ok) throw new Error(`加载运行详情失败（HTTP ${response.status}）`);
        return (await response.json()) as { run?: RunResult };
      })
      .then((data) => {
        if (!cancelled) setDetail(data.run || null);
      })
      .catch((caught) => {
        if (!cancelled) {
          setDetailError(caught instanceof Error ? caught.message : String(caught));
          setDetail(null);
        }
      })
      .finally(() => {
        if (!cancelled) setDetailLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [selectedId]);

  const filteredRuns = runs;
  const totalPages = Math.max(1, Math.ceil(total / pageSize));

  const hasActiveFilters =
    caseFilter !== 'all' ||
    modeFilter !== 'all' ||
    statusFilter !== 'all' ||
    scenarioFilter !== 'all' ||
    search.trim().length > 0;

  function selectRun(runId: string) {
    setSelectedId(runId);
    if (typeof window !== 'undefined') {
      window.history.replaceState(null, '', `/logs?run=${encodeURIComponent(runId)}`);
    }
  }

  function clearFilters() {
    setCaseFilter('all');
    setModeFilter('all');
    setStatusFilter('all');
    setScenarioFilter('all');
    setSearch('');
    setPage(0);
  }

  function downloadList() {
    const blob = new Blob([JSON.stringify(filteredRuns, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const anchor = document.createElement('a');
    anchor.href = url;
    anchor.download = `nexus-runs-${new Date().toISOString().slice(0, 10)}.json`;
    anchor.click();
    URL.revokeObjectURL(url);
  }

  async function refreshAll() {
    await Promise.all([loadRuns(), loadStats()]);
  }

  return (
    <div className="mx-auto max-w-7xl px-5 py-12">
      <div className="flex flex-wrap items-start justify-between gap-5">
        <div className="max-w-3xl">
          <div className="flex items-center gap-2 font-mono text-[10px] uppercase tracking-[0.22em] text-muted-foreground">
            <ScrollText className="h-3.5 w-3.5 text-info" />
            audit trail / every decision
          </div>
          <h1 className="mt-4 text-3xl font-semibold tracking-[-0.035em] text-foreground sm:text-4xl">
            调度与容灾日志
          </h1>
          <p className="mt-4 text-sm leading-7 text-muted-foreground">
            每次运行的输入、路由、模型调用、重试、熔断、降级、合规命中与最终判定都在同一条 trace 中。
            可按用例、模式、状态和故障场景筛选，点击任意记录查看完整时间线。
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <Button variant="subtle" size="sm" onClick={() => void refreshAll()} disabled={loading}>
            <RefreshCw className={cn('h-3.5 w-3.5', loading && 'animate-spin')} />
            刷新
          </Button>
          <Button variant="subtle" size="sm" onClick={downloadList} disabled={filteredRuns.length === 0}>
            <Download className="h-3.5 w-3.5" />
            导出本页
          </Button>
        </div>
      </div>

      <div className="mt-6 flex flex-wrap items-center gap-2">
        <Badge variant="cyan">累计运行 {stats.totalRuns}</Badge>
        <Badge variant="amber">容灾切换 {stats.failoverRuns}</Badge>
        <Badge variant="rose">合规命中 {stats.complianceHits}</Badge>
        <Badge variant="emerald">任务完成率 {Math.round(stats.successRate * 100)}%</Badge>
      </div>

      <div className="mt-8 grid gap-5 lg:grid-cols-12">
        <div className="space-y-5 lg:col-span-5">
          <div className="rounded-2xl border border-border bg-card/90 p-4 backdrop-blur-xl">
            <div className="mb-3 flex items-center justify-between">
              <span className="font-mono text-[10px] uppercase tracking-[0.18em] text-muted-foreground">
                filters
              </span>
              {hasActiveFilters && (
                <button
                  type="button"
                  onClick={clearFilters}
                  className="text-[11px] text-info transition hover:text-info"
                >
                  清除筛选
                </button>
              )}
            </div>
            <div className="relative">
              <Search className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-muted-foreground" />
              <Input
                value={search}
                onChange={(event) => {
                  setSearch(event.target.value);
                  setPage(0);
                }}
                placeholder="搜索 runId / 用例 / 输入 / 胜出引擎"
                className="pl-9"
                aria-label="搜索运行记录"
              />
            </div>
            <div className="mt-2 grid grid-cols-2 gap-2">
              <Select
                value={caseFilter}
                onChange={(event) => {
                  setCaseFilter(event.target.value);
                  setPage(0);
                }}
                aria-label="按用例筛选"
              >
                <option value="all">全部用例</option>
                {cases.map((item) => (
                  <option key={item.id} value={item.id}>
                    {item.name}
                  </option>
                ))}
              </Select>
              <Select
                value={modeFilter}
                onChange={(event) => {
                  setModeFilter(event.target.value);
                  setPage(0);
                }}
                aria-label="按模式筛选"
              >
                <option value="all">全部模式</option>
                <option value="route">自动路由</option>
                <option value="hedge">竞速并行</option>
                <option value="fuse">融合评审</option>
                <option value="single">单模型基线</option>
              </Select>
              <Select
                value={statusFilter}
                onChange={(event) => {
                  setStatusFilter(event.target.value);
                  setPage(0);
                }}
                aria-label="按状态筛选"
              >
                <option value="all">全部状态</option>
                <option value="success">任务完成</option>
                <option value="failed">未通过</option>
                <option value="blocked">合规拦截</option>
              </Select>
              <Select
                value={scenarioFilter}
                onChange={(event) => {
                  setScenarioFilter(event.target.value);
                  setPage(0);
                }}
                aria-label="按场景筛选"
              >
                <option value="all">全部场景</option>
                <option value="normal">正常场景</option>
                <option value="fault">故障注入</option>
                <option value="tail">尾延迟</option>
                <option value="compliance">合规演练</option>
              </Select>
            </div>
          </div>

          <div className="rounded-2xl border border-border bg-card/90 backdrop-blur-xl">
            <div className="flex items-center justify-between border-b border-border px-4 py-3">
              <div>
                <div className="font-mono text-[10px] uppercase tracking-[0.18em] text-muted-foreground">
                  run records
                </div>
                <div className="mt-1 text-xs text-foreground/80">
                  本页 {runs.length} / 共 {total} 条 · 第 {page + 1} / {totalPages} 页
                </div>
              </div>
              {loading && <Loader2 className="h-4 w-4 animate-spin text-info" />}
            </div>
            <div className="max-h-[620px] space-y-2 overflow-y-auto scrollbar-thin p-3">
              {error && (
                <div className="rounded-xl border border-danger-border bg-danger-soft px-3 py-3 text-xs text-danger">
                  {error}
                </div>
              )}
              {!loading && filteredRuns.length === 0 && !error && (
                <div className="rounded-xl border border-dashed border-border px-4 py-10 text-center text-xs text-muted-foreground">
                  {total === 0
                    ? '还没有运行记录。回到工作台执行一次调度后会出现在这里。'
                    : '没有符合筛选条件的运行记录。'}
                </div>
              )}
              {filteredRuns.map((run) => {
                const fault = parseFault(run);
                const selected = run.id === selectedId;
                return (
                  <button
                    key={run.id}
                    type="button"
                    onClick={() => selectRun(run.id)}
                    title={run.inputPreview || run.id}
                    className={cn(
                      'w-full rounded-xl border px-3 py-3 text-left transition',
                      selected
                        ? 'border-info-border bg-info-soft ring-1 ring-info/10'
                        : 'border-border bg-surface-muted/60 hover:border-border-strong hover:bg-surface-muted',
                    )}
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <div className="truncate text-xs font-medium text-foreground">{run.caseName}</div>
                        <div className="mt-1 truncate font-mono text-[9px] text-muted-foreground">
                          {run.id} · {formatDateTime(run.createdAt)}
                        </div>
                      </div>
                      <Badge variant={statusBadgeVariant(run.status)}>{statusLabel(run.status)}</Badge>
                    </div>
                    <div className="mt-2 flex flex-wrap items-center gap-1.5">
                      <Badge variant="outline">{modeLabel(run.mode)}</Badge>
                      {run.scenario && (
                        <Badge variant="slate">{SCENARIO_LABELS[run.scenario] || run.scenario}</Badge>
                      )}
                      {fault && (
                        <Badge variant="amber">
                          {FAULT_LABELS[fault.type] || fault.type}
                        </Badge>
                      )}
                      {run.passed === true && (
                        <Badge variant="emerald">通过 {run.score ?? ''}</Badge>
                      )}
                      {run.passed === false && (
                        <Badge variant="rose">未通过 {run.score ?? ''}</Badge>
                      )}
                    </div>
                    <div className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-1 font-mono text-[9px] uppercase tracking-[0.08em] text-muted-foreground">
                      <span>{formatMs(run.durationMs)}</span>
                      <span>{formatTokens(run.tokens)} tokens</span>
                      <span>胜出 {winnerText(engines, run.winner)}</span>
                    </div>
                  </button>
                );
              })}
            </div>
            <div className="flex items-center justify-between border-t border-border px-4 py-3">
              <span className="text-[11px] text-muted-foreground">
                第 {page + 1} / {totalPages} 页
              </span>
              <div className="flex items-center gap-2">
                <Button
                  variant="subtle"
                  size="sm"
                  onClick={() => setPage((current) => Math.max(0, current - 1))}
                  disabled={page === 0 || loading}
                >
                  上一页
                </Button>
                <Button
                  variant="subtle"
                  size="sm"
                  onClick={() => setPage((current) => Math.min(totalPages - 1, current + 1))}
                  disabled={page + 1 >= totalPages || loading}
                >
                  下一页
                </Button>
              </div>
            </div>
          </div>
        </div>

        <div className="lg:col-span-7">
          {!selectedId && (
            <div className="flex min-h-[360px] flex-col items-center justify-center rounded-2xl border border-dashed border-border bg-surface-muted/60 px-6 text-center">
              <span className="grid h-12 w-12 place-items-center rounded-2xl border border-border bg-surface-muted/60">
                <ScrollText className="h-5 w-5 text-muted-foreground" />
              </span>
              <div className="mt-4 text-sm text-foreground/80">选择左侧一条运行记录</div>
              <p className="mt-1 text-xs text-muted-foreground">查看完整 trace、合规报告与模型原始输出。</p>
            </div>
          )}

          {selectedId && detailLoading && (
            <div className="space-y-3 rounded-2xl border border-border bg-card/90 p-5">
              <Skeleton className="h-5 w-48" />
              <Skeleton className="h-4 w-72" />
              <Skeleton className="h-24 w-full" />
              <Skeleton className="h-40 w-full" />
            </div>
          )}

          {selectedId && !detailLoading && detailError && (
            <div className="flex items-start gap-2 rounded-2xl border border-danger-border bg-danger-soft px-4 py-4 text-xs text-danger">
              <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
              {detailError}
            </div>
          )}

          {selectedId && !detailLoading && detail && (
            <div className="space-y-4">
              <div className="rounded-2xl border border-border bg-card/90 p-5 backdrop-blur-xl">
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div>
                    <div className="font-mono text-[10px] uppercase tracking-[0.2em] text-muted-foreground">
                      run detail
                    </div>
                    <h2 className="mt-2 text-lg font-semibold tracking-tight text-foreground">
                      {detail.caseName}
                    </h2>
                    <div className="mt-1 font-mono text-[10px] text-muted-foreground">
                      {detail.runId} · {formatDateTime(detail.createdAt)}
                    </div>
                  </div>
                  <div className="flex flex-wrap items-center gap-1.5">
                    <Badge variant="outline">{modeLabel(detail.mode)}</Badge>
                    {detail.fault && detail.fault.type !== 'none' && (
                      <Badge variant="amber">
                        故障注入 · {FAULT_LABELS[detail.fault.type] || detail.fault.type}
                      </Badge>
                    )}
                    {detail.compliance.input.hits.length + (detail.compliance.output?.hits.length || 0) > 0 && (
                      <Badge variant="rose">
                        <ShieldCheck className="h-3 w-3" />
                        合规命中
                      </Badge>
                    )}
                  </div>
                </div>
                <details className="mt-4 rounded-xl border border-border bg-surface-muted/60">
                  <summary className="flex cursor-pointer list-none items-center justify-between px-3 py-2.5 text-[11px] text-muted-foreground transition hover:text-foreground/80">
                    <span>查看本次输入（已脱敏 / 已改写）</span>
                    <ArrowRight className="h-3 w-3" />
                  </summary>
                  <pre className="max-h-48 overflow-auto whitespace-pre-wrap border-t border-border bg-code px-3 py-3 text-[10px] leading-5 text-code-foreground">
                    {detail.input}
                  </pre>
                </details>
              </div>

              <div className="rounded-2xl border border-border bg-card/90 p-5 backdrop-blur-xl">
                <ResultPanel result={detail} engines={engines} initialTab="trace" />
              </div>
            </div>
          )}

          {selectedId && !detailLoading && !detail && !detailError && (
            <div className="flex min-h-[300px] flex-col items-center justify-center rounded-2xl border border-dashed border-border bg-surface-muted/60 px-6 text-center text-xs text-muted-foreground">
              <XCircle className="h-6 w-6 text-muted-foreground" />
              <div className="mt-3">未找到这条运行记录，可能已被清理。</div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
