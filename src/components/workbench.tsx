'use client';

import { useEffect, useMemo, useRef, useState } from 'react';
import Link from 'next/link';
import {
  Activity,
  AlertTriangle,
  ArrowRight,
  ArrowUpRight,
  CheckCircle2,
  Clock,
  GitMerge,
  Loader2,
  Play,
  RotateCcw,
  Route,
  ShieldAlert,
  ShieldCheck,
  Square,
  Target,
  Zap,
  type LucideIcon,
} from 'lucide-react';
import { toast } from 'sonner';
import { CaseSelector } from '@/components/case-selector';
import { ModeSelector } from '@/components/mode-selector';
import { selectFuseEngines, selectHedgeEngines } from '@/lib/engine-policy';
import { ResultPanel } from '@/components/result-panel';
import { TraceTimeline } from '@/components/trace-timeline';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Select } from '@/components/ui/select';
import { Textarea } from '@/components/ui/textarea';
import {
  ACCENT_CLASSES,
  FAULT_DESCRIPTIONS,
  FAULT_LABELS,
  formatMs,
  formatPercent,
  formatTokens,
} from '@/lib/format';
import { cn } from '@/lib/utils';
import type {
  BusinessCase,
  EnginePublic,
  FaultType,
  Mode,
  RunResult,
  TraceStep,
  WorkbenchStats,
} from '@/lib/types';

type RunOverrides = {
  caseId?: string;
  mode?: Mode;
  faultType?: FaultType;
  faultTarget?: string;
  input?: string;
  singleEngineId?: string;
};

const quickActions: Array<{
  key: string;
  label: string;
  hint: string;
  icon: LucideIcon;
  accent: 'cyan' | 'amber' | 'violet' | 'rose' | 'emerald';
  overrides: RunOverrides;
}> = [
  {
    key: 'route',
    label: '自动路由',
    hint: '电商文案 · flash 首跳',
    icon: Route,
    accent: 'cyan',
    overrides: { caseId: 'copy', mode: 'route', faultType: 'none', faultTarget: 'auto' },
  },
  {
    key: 'failover',
    label: '故障切换',
    hint: '超时注入 → 自动降级',
    icon: Zap,
    accent: 'amber',
    overrides: {
      caseId: 'contract',
      mode: 'route',
      faultType: 'timeout',
      faultTarget: 'pro',
    },
  },
  {
    key: 'fuse',
    label: '融合评审',
    hint: '多模型候选 + 评审',
    icon: GitMerge,
    accent: 'violet',
    overrides: { caseId: 'copy', mode: 'fuse', faultType: 'none', faultTarget: 'auto' },
  },
  {
    key: 'compliance',
    label: '敏感词演示',
    hint: '输入改写 → 输出复检',
    icon: ShieldAlert,
    accent: 'rose',
    overrides: { caseId: 'compliance', mode: 'route', faultType: 'none', faultTarget: 'auto' },
  },
  {
    key: 'baseline',
    label: '单模型基线',
    hint: '合同审阅 · 不降级',
    icon: Target,
    accent: 'emerald',
    overrides: {
      caseId: 'contract',
      mode: 'single',
      faultType: 'none',
      faultTarget: 'auto',
      singleEngineId: 'pro',
    },
  },
];

function EngineChip({ engine, label }: { engine: EnginePublic; label?: string }) {
  const accent = ACCENT_CLASSES[engine.accent];
  return (
    <span
      className={cn(
        'inline-flex items-center gap-1.5 rounded-full border px-2 py-1 text-[10px]',
        accent.border,
        accent.bg,
      )}
    >
      <span className={cn('h-1.5 w-1.5 rounded-full', accent.dot)} />
      {label && <span className="font-mono text-[9px] uppercase tracking-[0.12em] text-muted-foreground">{label}</span>}
      <span className="text-foreground">{engine.shortName}</span>
    </span>
  );
}

function StatCard({
  icon: Icon,
  label,
  value,
  hint,
  tone,
}: {
  icon: LucideIcon;
  label: string;
  value: string;
  hint: string;
  tone: string;
}) {
  return (
    <div className="group relative overflow-hidden rounded-2xl border border-border bg-card/90 px-4 py-4 backdrop-blur-xl transition hover:border-border-strong">
      <div className="pointer-events-none absolute -right-8 -top-8 h-24 w-24 rounded-full bg-surface-muted/60 blur-2xl" />
      <div className="relative flex items-center justify-between">
        <span className="font-mono text-[9px] uppercase tracking-[0.18em] text-muted-foreground">{label}</span>
        <span className={cn('grid h-7 w-7 place-items-center rounded-lg border border-border bg-surface-muted/60', tone)}>
          <Icon className="h-3.5 w-3.5" />
        </span>
      </div>
      <div className="relative mt-3 text-2xl font-semibold tracking-tight text-foreground">{value}</div>
      <div className="relative mt-1 text-[10px] text-muted-foreground">{hint}</div>
    </div>
  );
}

export function Workbench({
  engines,
  cases,
  initialCaseId,
  initialStats,
  judgeEngineId,
}: {
  engines: EnginePublic[];
  cases: BusinessCase[];
  initialCaseId?: string;
  initialStats: WorkbenchStats;
  judgeEngineId?: string;
}) {
  const initialCase = useMemo(
    () => cases.find((item) => item.id === initialCaseId) || cases.find((item) => item.id === 'copy') || cases[0],
    [cases, initialCaseId],
  );
  const [selectedCaseId, setSelectedCaseId] = useState(initialCase?.id || 'copy');
  const [input, setInput] = useState(initialCase?.defaultInput || '');
  const [mode, setMode] = useState<Mode>('route');
  const [singleEngineId, setSingleEngineId] = useState('pro');
  const [faultType, setFaultType] = useState<FaultType>('none');
  const [faultTarget, setFaultTarget] = useState('auto');
  const [traceSteps, setTraceSteps] = useState<TraceStep[]>([]);
  const [result, setResult] = useState<RunResult | null>(null);
  const [isRunning, setIsRunning] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [stats, setStats] = useState<WorkbenchStats>(initialStats);
  const abortRef = useRef<AbortController | null>(null);
  const runningRef = useRef(false);
  const inputRef = useRef<HTMLTextAreaElement | null>(null);

  const selectedCase = useMemo(
    () => cases.find((item) => item.id === selectedCaseId) || cases[0],
    [cases, selectedCaseId],
  );
  const activeEngines = useMemo(() => engines.filter((engine) => engine.configured), [engines]);
  const singleEngine = useMemo(
    () =>
      activeEngines.find((engine) => engine.id === singleEngineId) ||
      activeEngines.find((engine) => engine.id === 'pro') ||
      activeEngines[0],
    [activeEngines, singleEngineId],
  );
  const highComplexity = selectedCase
    ? selectedCase.requiresJson ||
      selectedCase.taskType === 'structured' ||
      selectedCase.taskType === 'service' ||
      selectedCase.risk === 'high'
    : false;
  const routePrimary = activeEngines.find((engine) => engine.id === (highComplexity ? 'pro' : 'flash')) || activeEngines[0];
  const routeFallbacks = activeEngines.filter((engine) => engine.id !== routePrimary?.id);
  const parallelEngines = useMemo(() => {
    if (mode === 'hedge') return selectHedgeEngines(activeEngines);
    if (mode === 'fuse') {
      const excludeJudge = selectedCase && !selectedCase.requiresJson && activeEngines.length >= 3;
      return selectFuseEngines(activeEngines, excludeJudge ? judgeEngineId : undefined);
    }
    return [];
  }, [activeEngines, judgeEngineId, mode, selectedCase]);

  useEffect(() => {
    return () => {
      abortRef.current?.abort();
    };
  }, []);

  async function refreshStats() {
    try {
      const response = await fetch('/api/stats', { cache: 'no-store' });
      if (!response.ok) return;
      const data = (await response.json()) as { stats?: WorkbenchStats };
      if (data.stats) setStats(data.stats);
    } catch {
      // Stats are a secondary UI aid; keep the last known values.
    }
  }

  function handleCaseChange(id: string) {
    if (isRunning) return;
    const next = cases.find((item) => item.id === id);
    if (!next) return;
    setSelectedCaseId(id);
    setInput(next.defaultInput);
    setResult(null);
    setTraceSteps([]);
    setError(null);
    if (next.id === 'custom') {
      setTimeout(() => inputRef.current?.focus(), 60);
    }
  }

  function handleModeChange(next: Mode) {
    setMode(next);
    if (next === 'single' && activeEngines.length > 0 && !activeEngines.some((engine) => engine.id === singleEngineId)) {
      setSingleEngineId(activeEngines[0].id);
    }
  }

  function handleFaultTypeChange(next: FaultType) {
    setFaultType(next);
    if (next === 'none') setFaultTarget('auto');
  }

  function handleReset() {
    if (runningRef.current) return;
    setInput(selectedCase?.defaultInput || '');
    setMode('route');
    setSingleEngineId('pro');
    setFaultType('none');
    setFaultTarget('auto');
    setResult(null);
    setTraceSteps([]);
    setError(null);
    toast.success('已重置工作台');
  }

  function handleStop() {
    if (abortRef.current) {
      abortRef.current.abort();
      toast.info('已请求停止本次调度');
    }
  }

  async function runWith(overrides: RunOverrides = {}) {
    if (runningRef.current) return;
    const nextCase = cases.find((item) => item.id === (overrides.caseId || selectedCaseId)) || selectedCase;
    if (!nextCase) return;
    const nextInput =
      overrides.input !== undefined
        ? overrides.input
        : overrides.caseId
          ? nextCase.defaultInput
          : input;
    const nextMode = overrides.mode || mode;
    const nextFaultType = overrides.faultType || faultType;
    const nextFaultTarget = overrides.faultTarget || faultTarget;
    const nextSingleEngineId = overrides.singleEngineId || singleEngineId;
    const nextSingleEngine =
      activeEngines.find((engine) => engine.id === nextSingleEngineId) ||
      activeEngines.find((engine) => engine.id === 'pro') ||
      activeEngines[0];

    if (!nextInput.trim()) {
      toast.error('请输入任务内容');
      inputRef.current?.focus();
      return;
    }
    if (activeEngines.length === 0) {
      toast.error('未配置可用模型，请检查环境变量');
      return;
    }
    if (nextMode === 'single' && !nextSingleEngine) {
      toast.error('单模型模式没有可用引擎');
      return;
    }

    setSelectedCaseId(nextCase.id);
    setInput(nextInput);
    setMode(nextMode);
    setFaultType(nextFaultType);
    setFaultTarget(nextFaultTarget);
    setSingleEngineId(nextSingleEngine?.id || nextSingleEngineId);
    setResult(null);
    setTraceSteps([]);
    setError(null);
    setIsRunning(true);
    runningRef.current = true;

    const controller = new AbortController();
    abortRef.current = controller;
    let receivedResult = false;
    let streamError: string | null = null;

    const upsertStep = (step: TraceStep) => {
      setTraceSteps((previous) => {
        const index = previous.findIndex((item) => item.id === step.id);
        if (index === -1) return [...previous, step].sort((a, b) => a.seq - b.seq);
        const next = [...previous];
        next[index] = step;
        return next;
      });
    };

    const handlePayload = (payload: Record<string, unknown>) => {
      const type = String(payload.type || '');
      if (type === 'step' && payload.step && typeof payload.step === 'object') {
        upsertStep(payload.step as TraceStep);
      } else if (type === 'result' && payload.result && typeof payload.result === 'object') {
        const nextResult = payload.result as RunResult;
        receivedResult = true;
        setResult(nextResult);
        setTraceSteps(nextResult.trace || []);
        void refreshStats();
      } else if (type === 'error') {
        const message = String(payload.message || '调度失败');
        streamError = message;
        setError(message);
      } else if (type === 'warning') {
        toast.warning(String(payload.message || '调度过程中出现警告'));
      }
    };

    try {
      const response = await fetch('/api/run', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        signal: controller.signal,
        body: JSON.stringify({
          caseId: nextCase.id,
          input: nextInput,
          mode: nextMode,
          engineId: nextMode === 'single' ? nextSingleEngine?.id : undefined,
          faultType: nextFaultType,
          faultEngineId: nextFaultTarget === 'auto' ? undefined : nextFaultTarget,
          scenario:
            nextFaultType !== 'none'
              ? 'fault'
              : nextCase.id === 'compliance'
                ? 'compliance'
                : 'normal',
        }),
      });

      if (!response.ok) {
        const text = await response.text();
        let message = text || `HTTP ${response.status}`;
        try {
          const data = JSON.parse(text) as { message?: string; error?: string };
          message = data.message || data.error || message;
        } catch {
          // keep raw text
        }
        throw new Error(message);
      }
      if (!response.body) throw new Error('浏览器不支持流式响应');

      const reader = response.body.getReader();
      const decoder = new TextDecoder();
      let buffer = '';
      while (true) {
        const { value, done } = await reader.read();
        if (done) break;
        buffer += decoder.decode(value, { stream: true });
        const chunks = buffer.split(/\r?\n\r?\n/);
        buffer = chunks.pop() || '';
        for (const chunk of chunks) {
          for (const line of chunk.split(/\r?\n/)) {
            if (!line.startsWith('data:')) continue;
            const raw = line.slice(5).trim();
            if (!raw) continue;
            try {
              handlePayload(JSON.parse(raw) as Record<string, unknown>);
            } catch {
              // Ignore malformed heartbeat/partial frames.
            }
          }
        }
      }
      if (buffer.trim()) {
        for (const line of buffer.split(/\r?\n/)) {
          if (!line.startsWith('data:')) continue;
          const raw = line.slice(5).trim();
          if (!raw) continue;
          try {
            handlePayload(JSON.parse(raw) as Record<string, unknown>);
          } catch {
            // Ignore an incomplete trailing frame.
          }
        }
      }
      if (!receivedResult && !streamError && !controller.signal.aborted) {
        setError('连接已结束，但未收到完整结果；请查看调度日志。');
      }
    } catch (caught) {
      const aborted =
        controller.signal.aborted ||
        (caught instanceof DOMException && caught.name === 'AbortError') ||
        (caught instanceof Error && caught.name === 'AbortError');
      if (aborted) {
        setError('已取消本次运行');
      } else {
        const message = caught instanceof Error ? caught.message : String(caught);
        setError(message);
        toast.error(`调度失败：${message}`);
      }
    } finally {
      runningRef.current = false;
      setIsRunning(false);
      if (abortRef.current === controller) abortRef.current = null;
    }
  }

  async function handleKeyDown(event: React.KeyboardEvent<HTMLTextAreaElement>) {
    if ((event.metaKey || event.ctrlKey) && event.key === 'Enter') {
      event.preventDefault();
      if (!isRunning) await runWith();
    }
  }

  return (
    <div>
      <section className="relative overflow-hidden border-b border-border">
        <div className="pointer-events-none absolute inset-0 bg-grid-fade opacity-70" />
        <div className="pointer-events-none absolute -left-32 top-20 h-72 w-72 rounded-full bg-info-soft blur-3xl" />
        <div className="relative mx-auto grid max-w-7xl gap-10 px-5 pb-12 pt-12 lg:grid-cols-12 lg:items-center lg:pt-16">
          <div className="animate-fade-up lg:col-span-7">
            <div className="flex flex-wrap items-center gap-2">
              <Badge variant="cyan">assignment 0324</Badge>
              <Badge variant="outline">multi-model orchestration</Badge>
              <Badge variant="emerald">live demo</Badge>
            </div>
            <h1 className="mt-6 max-w-3xl text-4xl font-semibold leading-[1.06] tracking-[-0.045em] text-foreground sm:text-5xl lg:text-6xl">
              多模型协同
              <span className="block text-gradient">调度台</span>
            </h1>
            <p className="mt-5 max-w-2xl text-sm leading-7 text-muted-foreground sm:text-[15px]">
              同一业务任务，自动路由到最合适的模型；关键任务并行竞速或融合评审；接口失败、超时、限流时自动切换。
              每一步模型调用、合规命中与容灾切换，都收进同一条可复盘的时间线。
            </p>
            <div className="mt-7 flex flex-wrap items-center gap-3">
              <Button
                size="lg"
                onClick={() => document.getElementById('console')?.scrollIntoView({ behavior: 'smooth' })}
              >
                <Play className="h-4 w-4" />
                进入工作台
              </Button>
              <Link
                href="/report"
                className="inline-flex h-12 items-center gap-2 rounded-xl border border-border bg-surface-muted/60 px-5 text-sm text-foreground transition hover:border-border-strong hover:bg-surface-muted"
              >
                查看对比报告
                <ArrowUpRight className="h-4 w-4" />
              </Link>
            </div>
            <div className="mt-8 flex flex-wrap items-center gap-x-6 gap-y-2 font-mono text-[10px] uppercase tracking-[0.16em] text-muted-foreground">
              <span className="inline-flex items-center gap-2">
                <ShieldCheck className="h-3.5 w-3.5 text-success" />
                input + output guard
              </span>
              <span className="inline-flex items-center gap-2">
                <Zap className="h-3.5 w-3.5 text-warning" />
                timeout / 429 / 5xx failover
              </span>
              <span className="inline-flex items-center gap-2">
                <GitMerge className="h-3.5 w-3.5 text-violet" />
                hedge + fuse modes
              </span>
            </div>
          </div>

          <div className="animate-fade-up lg:col-span-5" style={{ animationDelay: '90ms' }}>
            <div className="relative overflow-hidden rounded-2xl border border-border bg-card/90 p-5 shadow-float backdrop-blur-xl">
              <div className="pointer-events-none absolute -right-20 -top-24 h-64 w-64 rounded-full bg-info-soft blur-3xl" />
              <div className="pointer-events-none absolute -bottom-24 -left-16 h-52 w-52 rounded-full bg-violet-soft blur-3xl" />
              <div className="relative flex items-center justify-between">
                <span className="font-mono text-[10px] uppercase tracking-[0.22em] text-muted-foreground">
                  live system
                </span>
                <Badge variant="emerald">online</Badge>
              </div>
              <div className="relative mt-5 flex items-end gap-3">
                <span className="text-5xl font-semibold tracking-[-0.04em] text-foreground">
                  {activeEngines.length}
                </span>
                <div className="pb-1">
                  <div className="text-xs text-foreground/80">个模型在线</div>
                  <div className="mt-0.5 font-mono text-[10px] text-muted-foreground">
                    {activeEngines.map((engine) => engine.shortName).join(' + ') || '等待配置'}
                  </div>
                </div>
              </div>
              <div className="relative mt-5 space-y-2">
                {activeEngines.length === 0 ? (
                  <div className="rounded-lg border border-warning-border bg-warning-soft px-3 py-2 text-[11px] text-warning">
                    尚未检测到可用模型。请配置 DEEPSEEK_API_KEY、QWEN_API_KEY 或 ZHIPU_API_KEY。
                  </div>
                ) : (
                  activeEngines.map((engine) => (
                    <div
                      key={engine.id}
                      className="flex items-center justify-between gap-3 rounded-lg border border-border bg-surface-muted/60 px-3 py-2"
                    >
                      <div className="flex min-w-0 items-center gap-2">
                        <span className={cn('h-1.5 w-1.5 shrink-0 rounded-full', ACCENT_CLASSES[engine.accent].dot)} />
                        <div className="min-w-0">
                          <div className="truncate text-xs text-foreground">{engine.name}</div>
                          <div className="mt-0.5 truncate font-mono text-[9px] text-muted-foreground">
                            {engine.model}
                          </div>
                        </div>
                      </div>
                      <Badge variant="outline">{engine.badge}</Badge>
                    </div>
                  ))
                )}
              </div>
              <div className="relative mt-4 grid grid-cols-2 gap-2 text-[10px] text-muted-foreground">
                <div className="flex items-center gap-1.5 rounded-lg border border-border bg-surface-muted/60 px-2.5 py-2">
                  <ShieldCheck className="h-3.5 w-3.5 text-success" />
                  输入 / 输出合规
                </div>
                <div className="flex items-center gap-1.5 rounded-lg border border-border bg-surface-muted/60 px-2.5 py-2">
                  <Zap className="h-3.5 w-3.5 text-warning" />
                  超时 / 限流切换
                </div>
              </div>
            </div>
          </div>
        </div>
      </section>

      <section className="mx-auto max-w-7xl px-5">
        <div className="grid grid-cols-2 gap-3 py-6 lg:grid-cols-4">
          <StatCard
            icon={Activity}
            label="任务运行"
            value={String(stats.totalRuns)}
            hint={`累计 Tokens ${formatTokens(stats.totalTokens)}`}
            tone="text-info"
          />
          <StatCard
            icon={CheckCircle2}
            label="任务完成率"
            value={formatPercent(stats.successRate)}
            hint={`成功 ${stats.successRuns} / 总计 ${stats.totalRuns}`}
            tone="text-success"
          />
          <StatCard
            icon={Clock}
            label="平均响应"
            value={formatMs(stats.avgLatencyMs)}
            hint="成功任务端到端耗时"
            tone="text-violet"
          />
          <StatCard
            icon={Zap}
            label="容灾切换"
            value={String(stats.failoverRuns)}
            hint={`合规命中 ${stats.complianceHits} 次`}
            tone="text-warning"
          />
        </div>
      </section>

      <section id="console" className="mx-auto max-w-7xl scroll-mt-24 px-5 pb-16">
        <div className="grid gap-5 lg:grid-cols-12">
          <div className="animate-fade-up lg:col-span-5">
            <Card>
              <CardHeader>
                <div>
                  <span className="font-mono text-[10px] uppercase tracking-[0.22em] text-muted-foreground">
                    task console
                  </span>
                  <CardTitle className="mt-2 text-base">任务配置</CardTitle>
                  <CardDescription>
                    选择业务用例与调度模式；运行后查看实时时间线、结果和合规报告。
                  </CardDescription>
                </div>
                <Badge variant="outline">{activeEngines.length} engines</Badge>
              </CardHeader>
              <CardContent className="space-y-5 pt-5">
                {activeEngines.length === 0 && (
                  <div className="flex items-start gap-2 rounded-xl border border-warning-border bg-warning-soft px-3.5 py-3 text-xs text-warning">
                    <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
                    未检测到已配置的模型。请在 <code className="font-mono">.env.local</code> 中设置 API Key 后重启。
                  </div>
                )}

                <div>
                  <div className="mb-2 flex items-center justify-between">
                    <span className="font-mono text-[10px] uppercase tracking-[0.16em] text-muted-foreground">
                      业务用例
                    </span>
                    <span className="text-[10px] text-muted-foreground">{cases.length} 个用例</span>
                  </div>
                  <CaseSelector
                    cases={cases}
                    selectedId={selectedCaseId}
                    onChange={handleCaseChange}
                    disabled={isRunning}
                  />
                </div>

                <div>
                  <div className="mb-2 flex items-center justify-between">
                    <span className="font-mono text-[10px] uppercase tracking-[0.16em] text-muted-foreground">
                      调度模式
                    </span>
                    <span className="text-[10px] text-muted-foreground">真实模型调用</span>
                  </div>
                  <ModeSelector mode={mode} onChange={handleModeChange} disabled={isRunning} />
                </div>

                <div className="rounded-xl border border-border bg-surface-muted/60 px-3.5 py-3">
                  <div className="mb-2 flex items-center justify-between">
                    <span className="font-mono text-[10px] uppercase tracking-[0.16em] text-muted-foreground">
                      调度链
                    </span>
                    <span className="text-[10px] text-muted-foreground">
                      {mode === 'route' ? '自动路由' : mode === 'single' ? '基线' : mode === 'hedge' ? '竞速' : '融合'}
                    </span>
                  </div>
                  {mode === 'single' ? (
                    <div className="space-y-2">
                      <Select
                        value={singleEngine?.id || ''}
                        onChange={(event) => setSingleEngineId(event.target.value)}
                        disabled={isRunning || activeEngines.length === 0}
                        aria-label="选择单模型基线"
                      >
                        {activeEngines.map((engine) => (
                          <option key={engine.id} value={engine.id}>
                            {engine.name} · {engine.model}
                          </option>
                        ))}
                      </Select>
                      <p className="text-[10px] leading-relaxed text-muted-foreground">
                        只调用一个模型，不重试、不降级，用于和协同模式做对照。
                      </p>
                    </div>
                  ) : mode === 'route' ? (
                    <div className="space-y-2">
                      <div className="flex flex-wrap items-center gap-1.5">
                        {routePrimary ? <EngineChip engine={routePrimary} label="主" /> : null}
                        {routePrimary && routeFallbacks.length > 0 && (
                          <ArrowRight className="h-3 w-3 text-muted-foreground" />
                        )}
                        {routeFallbacks.map((engine) => (
                          <EngineChip key={engine.id} engine={engine} label="备" />
                        ))}
                      </div>
                      <p className="text-[10px] leading-relaxed text-muted-foreground">
                        {highComplexity
                          ? '结构化/高准确度任务优先旗舰模型，失败后按链降级。'
                          : '创意/轻任务优先快速模型，失败后按链降级。'}
                      </p>
                    </div>
                  ) : (
                    <div className="space-y-2">
                      <div className="flex flex-wrap items-center gap-1.5">
                        {parallelEngines.map((engine) => (
                          <EngineChip key={engine.id} engine={engine} label="并发" />
                        ))}
                      </div>
                      <p className="text-[10px] leading-relaxed text-muted-foreground">
                        {mode === 'hedge'
                          ? '两个模型同时回答，首个通过结构与合规校验的结果胜出，其余自动取消。'
                          : '多个模型同时回答，结构化任务合并字段，开放任务由评审模型融合。'}
                      </p>
                    </div>
                  )}
                </div>

                <div>
                  <div className="mb-2 flex items-center justify-between">
                    <span className="font-mono text-[10px] uppercase tracking-[0.16em] text-muted-foreground">
                      故障注入
                    </span>
                    <span className="text-[10px] text-muted-foreground">仅本次请求</span>
                  </div>
                  <div className={cn('grid gap-2', faultType === 'none' ? 'grid-cols-1' : 'grid-cols-2')}>
                    <Select
                      value={faultType}
                      onChange={(event) => handleFaultTypeChange(event.target.value as FaultType)}
                      disabled={isRunning}
                      aria-label="故障注入类型"
                    >
                      {(Object.keys(FAULT_LABELS) as FaultType[]).map((item) => (
                        <option key={item} value={item}>
                          {FAULT_LABELS[item]}
                        </option>
                      ))}
                    </Select>
                    {faultType !== 'none' && (
                      <Select
                        value={faultTarget}
                        onChange={(event) => setFaultTarget(event.target.value)}
                        disabled={isRunning}
                        aria-label="故障注入目标"
                      >
                        <option value="auto">自动（主引擎）</option>
                        {activeEngines.map((engine) => (
                          <option key={engine.id} value={engine.id}>
                            {engine.shortName}
                          </option>
                        ))}
                      </Select>
                    )}
                  </div>
                  <p className="mt-1.5 text-[10px] leading-relaxed text-muted-foreground">
                    {FAULT_DESCRIPTIONS[faultType]}
                  </p>
                </div>

                <div>
                  <div className="mb-2 flex items-center justify-between gap-2">
                    <label
                      htmlFor="task-input"
                      className="font-mono text-[10px] uppercase tracking-[0.16em] text-muted-foreground"
                    >
                      {selectedCase?.inputLabel || '任务输入'}
                    </label>
                    <div className="flex items-center gap-2 text-[10px] text-muted-foreground">
                      <span>{input.length} 字符</span>
                      <button
                        type="button"
                        disabled={isRunning}
                        onClick={() => setInput(selectedCase?.defaultInput || '')}
                        className="transition hover:text-foreground/80 disabled:opacity-40"
                      >
                        恢复默认
                      </button>
                    </div>
                  </div>
                  <Textarea
                    ref={inputRef}
                    id="task-input"
                    value={input}
                    onChange={(event) => setInput(event.target.value)}
                    onKeyDown={(event) => void handleKeyDown(event)}
                    disabled={isRunning}
                    rows={9}
                    className="min-h-[190px] font-mono text-[12px] leading-6"
                    placeholder={
                      selectedCase?.id === 'custom'
                        ? '请输入你的业务任务，例如：请把这份用户反馈整理成问题清单，并给出优先级建议……'
                        : '输入任务内容'
                    }
                  />
                  <p className="mt-1.5 text-[10px] leading-relaxed text-muted-foreground">
                    Ctrl / ⌘ + Enter 运行。故障注入会以 injected=true 写入日志，不会触发真实的外部计费错误。
                  </p>
                </div>

                <div className="flex items-center gap-2 pt-1">
                  <Button
                    size="lg"
                    className="flex-1"
                    onClick={() => void runWith()}
                    disabled={isRunning || activeEngines.length === 0}
                  >
                    {isRunning ? (
                      <Loader2 className="h-4 w-4 animate-spin" />
                    ) : (
                      <Play className="h-4 w-4" />
                    )}
                    {isRunning ? '调度中...' : '运行调度'}
                  </Button>
                  <Button
                    variant="outline"
                    size="icon"
                    className="h-12 w-12"
                    onClick={handleStop}
                    disabled={!isRunning}
                    title="停止本次调度"
                    aria-label="停止本次调度"
                  >
                    <Square className="h-4 w-4" />
                  </Button>
                  <Button
                    variant="ghost"
                    size="icon"
                    className="h-12 w-12"
                    onClick={handleReset}
                    disabled={isRunning}
                    title="重置工作台"
                    aria-label="重置工作台"
                  >
                    <RotateCcw className="h-4 w-4" />
                  </Button>
                </div>

                <div className="rounded-lg border border-border bg-surface-muted/60 px-3 py-2 text-[10px] leading-relaxed text-muted-foreground">
                  当前演示环境接入 {activeEngines.map((engine) => engine.name).join(' + ') || '未检测到模型'}。更多供应商适配器已内置，配置对应 API Key 后会自动进入调度链。
                </div>
              </CardContent>
            </Card>
          </div>

          <div className="space-y-5 lg:col-span-7">
            <Card className="animate-fade-up" style={{ animationDelay: '80ms' }}>
              <CardHeader>
                <div>
                  <span className="font-mono text-[10px] uppercase tracking-[0.22em] text-muted-foreground">
                    review path
                  </span>
                  <CardTitle className="mt-2 text-base">评审快速演示</CardTitle>
                  <CardDescription>
                    一键触发典型路径，全部走真实模型调用；适合在验收现场快速展示。
                  </CardDescription>
                </div>
                <Badge variant="outline">5 paths</Badge>
              </CardHeader>
              <CardContent className="pt-4">
                <div className="grid grid-cols-2 gap-2 sm:grid-cols-3 xl:grid-cols-5">
                  {quickActions.map((action) => {
                    const Icon = action.icon;
                    const accent = ACCENT_CLASSES[action.accent];
                    return (
                      <button
                        key={action.key}
                        type="button"
                        disabled={isRunning || activeEngines.length === 0}
                        onClick={() => {
                          const targetCase = cases.find((item) => item.id === action.overrides.caseId);
                          void runWith({
                            ...action.overrides,
                            input: action.overrides.input ?? targetCase?.defaultInput ?? '',
                          });
                        }}
                        className={cn(
                          'group rounded-xl border bg-surface-muted/60 px-3 py-2.5 text-left transition hover:bg-surface-muted disabled:cursor-not-allowed disabled:opacity-40',
                          accent.border,
                        )}
                      >
                        <div className="flex items-center gap-2">
                          <Icon className={cn('h-3.5 w-3.5', accent.text)} />
                          <span className="text-xs font-medium text-foreground">{action.label}</span>
                        </div>
                        <div className="mt-1.5 font-mono text-[9px] uppercase tracking-[0.1em] text-muted-foreground">
                          {action.hint}
                        </div>
                      </button>
                    );
                  })}
                </div>
              </CardContent>
            </Card>

            {error && (
              <div className="flex items-start gap-2 rounded-xl border border-danger-border bg-danger-soft px-4 py-3 text-xs text-danger">
                <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
                <div className="min-w-0 flex-1">
                  <div className="font-medium">调度未完成</div>
                  <p className="mt-1 break-words leading-relaxed text-danger">{error}</p>
                </div>
                <button
                  type="button"
                  onClick={() => void runWith()}
                  disabled={isRunning}
                  className="shrink-0 rounded-lg border border-danger-border px-2.5 py-1 text-[11px] text-danger transition hover:bg-danger-soft disabled:opacity-40"
                >
                  重试
                </button>
              </div>
            )}

            <Card className="animate-fade-up" style={{ animationDelay: '130ms' }}>
              <CardHeader>
                <div>
                  <span className="font-mono text-[10px] uppercase tracking-[0.22em] text-muted-foreground">
                    live trace
                  </span>
                  <CardTitle className="mt-2 flex items-center gap-2 text-base">
                    实时调度时间线
                    {isRunning && (
                      <span className="inline-flex items-center gap-1.5 text-[10px] font-normal text-info">
                        <Loader2 className="h-3 w-3 animate-spin" />
                        执行中
                      </span>
                    )}
                  </CardTitle>
                  <CardDescription>
                    输入合规 → 路由/竞速/融合 → 模型调用 → 输出复检 → 结果判定，一条 trace 全部留痕。
                  </CardDescription>
                </div>
                <div className="flex items-center gap-1.5">
                  <Badge variant="outline">{traceSteps.length} steps</Badge>
                  <Badge variant="cyan">SSE</Badge>
                </div>
              </CardHeader>
              <CardContent className="max-h-[520px] overflow-y-auto scrollbar-thin pt-4 pr-3">
                <TraceTimeline
                  steps={traceSteps}
                  emptyHint={
                    isRunning
                      ? '正在连接调度器，等待第一个事件…'
                      : '配置任务后点击“运行调度”，或使用上方评审快速演示。'
                  }
                />
              </CardContent>
            </Card>

            {result && (
              <Card className="animate-fade-up" style={{ animationDelay: '160ms' }}>
                <CardHeader>
                  <div>
                    <span className="font-mono text-[10px] uppercase tracking-[0.22em] text-muted-foreground">
                      run result
                    </span>
                    <CardTitle className="mt-2 text-base">调度结果</CardTitle>
                    <CardDescription>
                      最终输出、模型原答、合规报告和完整 trace 都可以在这里查看与导出。
                    </CardDescription>
                  </div>
                  <Badge variant="outline">trace ready</Badge>
                </CardHeader>
                <CardContent className="pt-5">
                  <ResultPanel result={result} engines={engines} />
                </CardContent>
              </Card>
            )}
          </div>
        </div>
      </section>
    </div>
  );
}
