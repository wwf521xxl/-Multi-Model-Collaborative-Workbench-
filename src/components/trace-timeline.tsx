'use client';

import {
  AlertTriangle,
  ArrowRightLeft,
  Braces,
  CircleDot,
  Clock,
  Cpu,
  Flag,
  GitMerge,
  Inbox,
  Loader2,
  Route,
  Scale,
  ShieldCheck,
  Wrench,
  Zap,
  type LucideIcon,
} from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import {
  ACCENT_CLASSES,
  engineAccentById,
  formatTime,
  formatTokens,
  traceStatusLabel,
} from '@/lib/format';
import { cn } from '@/lib/utils';
import type { TraceStep, TraceStepStatus, TraceStepType } from '@/lib/types';

const stepIcon: Record<TraceStepType, LucideIcon> = {
  input: Inbox,
  compliance_input: ShieldCheck,
  route: Route,
  model_call: Cpu,
  compliance_output: ShieldCheck,
  schema_check: Braces,
  repair: Wrench,
  judge: Scale,
  fallback: ArrowRightLeft,
  hedge: Zap,
  fuse: GitMerge,
  result: Flag,
  error: AlertTriangle,
  system: CircleDot,
};

const statusRing: Record<TraceStepStatus, string> = {
  ok: 'border-emerald-400/30 bg-emerald-400/10 text-emerald-300',
  running: 'border-cyan-400/40 bg-cyan-400/10 text-cyan-300',
  warn: 'border-amber-400/30 bg-amber-400/10 text-amber-300',
  error: 'border-rose-400/30 bg-rose-400/10 text-rose-300',
  blocked: 'border-rose-400/30 bg-rose-400/10 text-rose-300',
  cancelled: 'border-slate-400/20 bg-slate-400/10 text-slate-400',
};

const statusBadge: Record<TraceStepStatus, 'emerald' | 'cyan' | 'amber' | 'rose' | 'slate'> = {
  ok: 'emerald',
  running: 'cyan',
  warn: 'amber',
  error: 'rose',
  blocked: 'rose',
  cancelled: 'slate',
};

export function TraceTimeline({
  steps,
  className,
  emptyHint = '配置任务后点击运行，调度步骤会实时出现在这里。',
}: {
  steps: TraceStep[];
  className?: string;
  emptyHint?: string;
}) {
  if (steps.length === 0) {
    return (
      <div
        className={cn(
          'flex min-h-40 flex-col items-center justify-center gap-2 rounded-xl border border-dashed border-white/[0.08] bg-white/[0.015] px-6 py-8 text-center',
          className,
        )}
      >
        <span className="grid h-10 w-10 place-items-center rounded-full border border-white/10 bg-white/[0.03]">
          <Route className="h-4 w-4 text-slate-500" />
        </span>
        <p className="text-xs leading-relaxed text-slate-500">{emptyHint}</p>
      </div>
    );
  }

  return (
    <div className={cn('space-y-0', className)}>
      {steps.map((step, index) => {
        const Icon = stepIcon[step.type] || CircleDot;
        const accent = ACCENT_CLASSES[engineAccentById(step.engineId)];
        const injected = Boolean(step.data?.injected);
        const usage = step.data?.usage as
          | { totalTokens?: number; promptTokens?: number; completionTokens?: number }
          | undefined;
        const hits = Array.isArray(step.data?.hits) ? step.data.hits.length : 0;
        const isLast = index === steps.length - 1;
        return (
          <div key={step.id} className="relative flex gap-3 pb-4 last:pb-0">
            {!isLast && <span className="absolute left-3 top-7 h-[calc(100%-1.25rem)] w-px bg-white/[0.07]" />}
            <span
              className={cn(
                'relative z-10 mt-0.5 grid h-6 w-6 shrink-0 place-items-center rounded-full border',
                statusRing[step.status],
                step.status === 'running' && 'animate-pulse',
              )}
            >
              {step.status === 'running' ? (
                <Loader2 className="h-3 w-3 animate-spin" />
              ) : (
                <Icon className="h-3 w-3" />
              )}
            </span>
            <div className="min-w-0 flex-1 rounded-xl border border-white/[0.05] bg-white/[0.02] px-3 py-2.5">
              <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
                <span className="text-xs font-medium text-slate-200">{step.title}</span>
                <Badge variant={statusBadge[step.status]}>{traceStatusLabel(step.status)}</Badge>
                {step.engineName && (
                  <span
                    className={cn(
                      'inline-flex items-center gap-1 rounded-full border px-1.5 py-0.5 font-mono text-[9px]',
                      accent.border,
                      accent.bg,
                      accent.text,
                    )}
                  >
                    <span className={cn('h-1 w-1 rounded-full', accent.dot)} />
                    {step.engineName}
                  </span>
                )}
                {injected && <Badge variant="amber">injected</Badge>}
                {hits > 0 && <Badge variant="amber">{hits} 条命中</Badge>}
                {usage?.totalTokens ? (
                  <span className="font-mono text-[10px] text-slate-500">
                    {formatTokens(usage.totalTokens)} tokens
                  </span>
                ) : null}
              </div>
              {step.detail && (
                <p className="mt-1 break-words text-[11px] leading-relaxed text-slate-400">
                  {step.detail}
                </p>
              )}
              <div className="mt-1.5 flex flex-wrap items-center gap-x-3 gap-y-1 font-mono text-[9px] uppercase tracking-[0.1em] text-slate-600">
                <span className="inline-flex items-center gap-1">
                  <Clock className="h-2.5 w-2.5" />
                  {formatTime(step.timestamp)}
                </span>
                {typeof step.latencyMs === 'number' && <span>{step.latencyMs}ms</span>}
                <span>#{String(step.seq).padStart(2, '0')}</span>
              </div>
            </div>
          </div>
        );
      })}
    </div>
  );
}
