import { ArrowRight, ShieldAlert, ShieldCheck } from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import {
  complianceActionLabel,
  complianceCategoryLabel,
  complianceSeverityLabel,
  complianceStatusLabel,
} from '@/lib/format';
import { cn } from '@/lib/utils';
import type { ComplianceCategory, CompliancePhaseResult } from '@/lib/types';

const categoryBadge: Record<ComplianceCategory, 'amber' | 'rose' | 'cyan' | 'violet' | 'slate'> = {
  AD_EXTREME: 'amber',
  PROHIBITED: 'rose',
  PII: 'cyan',
  PROMPT_INJECTION: 'violet',
  CUSTOM: 'slate',
};

const statusBadge = {
  pass: 'emerald',
  hit: 'amber',
  rewritten: 'amber',
  masked: 'cyan',
  blocked: 'rose',
} as const;

function statusTone(status: CompliancePhaseResult['status']): string {
  if (status === 'pass') return 'border-emerald-400/20 bg-emerald-400/[0.06]';
  if (status === 'blocked') return 'border-rose-400/20 bg-rose-400/[0.06]';
  return 'border-amber-400/20 bg-amber-400/[0.05]';
}

function PhaseBlock({
  phase,
  title,
  result,
}: {
  phase: 'input' | 'output';
  title: string;
  result: CompliancePhaseResult | null;
}) {
  if (!result) {
    return (
      <div className="rounded-xl border border-dashed border-white/[0.08] bg-white/[0.015] px-4 py-4">
        <div className="flex items-center gap-2 text-xs text-slate-500">
          <ShieldAlert className="h-3.5 w-3.5" />
          {title}
        </div>
        <p className="mt-2 text-xs text-slate-600">尚未产生输出。</p>
      </div>
    );
  }
  return (
    <div className={cn('rounded-xl border px-4 py-4', statusTone(result.status))}>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          {result.status === 'blocked' ? (
            <ShieldAlert className="h-4 w-4 text-rose-300" />
          ) : (
            <ShieldCheck className="h-4 w-4 text-emerald-300" />
          )}
          <span className="text-xs font-medium text-slate-200">{title}</span>
          <Badge variant={statusBadge[result.status]}>{complianceStatusLabel(result.status)}</Badge>
          <span className="font-mono text-[10px] text-slate-500">
            {phase === 'input' ? 'INPUT' : 'OUTPUT'} · {result.originalLength} chars
          </span>
        </div>
        <span className="font-mono text-[10px] text-slate-500">{result.hits.length} hits</span>
      </div>
      {result.notes.length > 0 && (
        <div className="mt-2 space-y-1">
          {result.notes.map((note) => (
            <p key={note} className="text-[11px] leading-relaxed text-slate-400">
              {note}
            </p>
          ))}
        </div>
      )}
      {result.hits.length > 0 ? (
        <div className="mt-3 space-y-1.5">
          {result.hits.map((hit, index) => (
            <div
              key={`${hit.rule}-${hit.term}-${index}`}
              className="flex flex-wrap items-center gap-x-2 gap-y-1 rounded-lg border border-white/[0.06] bg-black/20 px-2.5 py-2 text-[11px]"
            >
              <Badge variant={categoryBadge[hit.category]}>{complianceCategoryLabel(hit.category)}</Badge>
              <span
                className={cn(
                  'rounded px-1.5 py-0.5 font-mono text-[10px]',
                  hit.severity === 'high'
                    ? 'bg-rose-400/10 text-rose-200'
                    : hit.severity === 'medium'
                      ? 'bg-amber-400/10 text-amber-200'
                      : 'bg-slate-400/10 text-slate-300',
                )}
              >
                {complianceSeverityLabel(hit.severity)}
              </span>
              <span className="rounded bg-white/[0.04] px-1.5 py-0.5 font-mono text-slate-300">
                {hit.term}
              </span>
              {hit.replacement && hit.replacement !== hit.term && (
                <>
                  <ArrowRight className="h-3 w-3 text-slate-600" />
                  <span className="rounded bg-emerald-400/10 px-1.5 py-0.5 font-mono text-emerald-200">
                    {hit.replacement}
                  </span>
                </>
              )}
              <span className="ml-auto text-[10px] text-slate-500">
                {complianceActionLabel(hit.action)}
              </span>
            </div>
          ))}
        </div>
      ) : (
        <p className="mt-3 text-[11px] text-slate-500">未命中规则，内容通过检查。</p>
      )}
    </div>
  );
}

export function CompliancePanel({
  compliance,
  className,
}: {
  compliance: { input: CompliancePhaseResult; output: CompliancePhaseResult | null };
  className?: string;
}) {
  return (
    <div className={cn('space-y-3', className)}>
      <PhaseBlock phase="input" title="输入合规检查" result={compliance.input} />
      <PhaseBlock phase="output" title="输出合规复检" result={compliance.output} />
    </div>
  );
}
