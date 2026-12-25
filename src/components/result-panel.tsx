'use client';
/* eslint-disable react-hooks/set-state-in-effect */

import { useEffect, useState } from 'react';
import Link from 'next/link';
import {
  AlertTriangle,
  CheckCircle2,
  Clock,
  Copy,
  Download,
  ExternalLink,
  FileJson,
  GitMerge,
  ShieldAlert,
  ShieldCheck,
  ThumbsDown,
  ThumbsUp,
  XCircle,
} from 'lucide-react';
import { toast } from 'sonner';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { CompliancePanel } from '@/components/compliance-panel';
import { TraceTimeline } from '@/components/trace-timeline';
import {
  formatMs,
  formatNumber,
  formatTokens,
  modeLabel,
  roleLabel,
  scoreTone,
  statusLabel,
} from '@/lib/format';
import { cn } from '@/lib/utils';
import type { EnginePublic, RunResult } from '@/lib/types';

type Tab = 'final' | 'trace' | 'answers' | 'compliance' | 'raw';

const statusMeta = {
  success: {
    label: '任务完成',
    variant: 'emerald' as const,
    icon: CheckCircle2,
  },
  failed: {
    label: '未通过',
    variant: 'amber' as const,
    icon: AlertTriangle,
  },
  blocked: {
    label: '合规拦截',
    variant: 'rose' as const,
    icon: ShieldAlert,
  },
};

function engineName(engines: EnginePublic[], id: string | undefined): string {
  if (!id) return '';
  return engines.find((engine) => engine.id === id)?.shortName || id;
}

function winnerLabel(engines: EnginePublic[], winner: string | undefined): string {
  if (!winner) return '';
  if (winner === 'fuse(merge)') return '融合合并';
  const merged = winner.match(/^fuse\((.+)\)$/);
  if (merged) return `融合评审 · ${engineName(engines, merged[1])}`;
  return engineName(engines, winner) || winner;
}

function roleBadge(role: string | undefined): 'cyan' | 'violet' | 'amber' | 'emerald' | 'slate' {
  switch (role) {
    case 'single':
      return 'emerald';
    case 'integrator':
      return 'violet';
    case 'repair':
      return 'amber';
    default:
      return 'cyan';
  }
}

export function ResultPanel({
  result,
  engines,
  initialTab = 'final',
}: {
  result: RunResult;
  engines: EnginePublic[];
  initialTab?: Tab;
}) {
  const [tab, setTab] = useState<Tab>(initialTab);
  const [feedback, setFeedback] = useState<'up' | 'down' | null>(null);
  const [feedbackPending, setFeedbackPending] = useState(false);

  useEffect(() => {
    setTab(initialTab);
    setFeedback(null);
    setFeedbackPending(false);
  }, [result.runId, initialTab]);

  const meta = statusMeta[result.status];
  const StatusIcon = meta.icon;
  const winner = winnerLabel(engines, result.winner);
  const hits =
    (result.compliance.input.hits.length || 0) +
    (result.compliance.output?.hits.length || 0);
  const passedChecks = result.evaluation?.checks.filter((check) => check.passed).length || 0;
  const totalChecks = result.evaluation?.checks.length || 0;

  async function copyText(text: string, label = '已复制') {
    if (!text) {
      toast.error('没有可复制的内容');
      return;
    }
    try {
      await navigator.clipboard.writeText(text);
      toast.success(label);
    } catch {
      toast.error('复制失败，请手动选择文本');
    }
  }

  function downloadJson() {
    const blob = new Blob([JSON.stringify(result, null, 2)], {
      type: 'application/json',
    });
    const url = URL.createObjectURL(blob);
    const anchor = document.createElement('a');
    anchor.href = url;
    anchor.download = `${result.runId}.json`;
    anchor.click();
    URL.revokeObjectURL(url);
    toast.success('已下载本次运行 JSON');
  }

  async function submitFeedback(rating: 'up' | 'down') {
    if (feedbackPending || feedback) return;
    setFeedbackPending(true);
    try {
      const response = await fetch('/api/feedback', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ runId: result.runId, rating }),
      });
      if (!response.ok) throw new Error('feedback failed');
      setFeedback(rating);
      toast.success(rating === 'up' ? '感谢反馈，已记录' : '已记录，我们会继续改进');
    } catch {
      toast.error('反馈提交失败，请稍后重试');
    } finally {
      setFeedbackPending(false);
    }
  }

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-2">
            <Badge variant={meta.variant}>
              <StatusIcon className="h-3 w-3" />
              {meta.label}
            </Badge>
            <Badge variant="outline">{modeLabel(result.mode)}</Badge>
            {winner && (
              <Badge variant="cyan">
                <GitMerge className="h-3 w-3" />
                {winner}
              </Badge>
            )}
            <span className="font-mono text-[10px] text-muted-foreground">{result.runId}</span>
          </div>
          <p className="mt-1.5 text-xs text-muted-foreground">
            {result.caseName}
            {result.evaluation ? ` · 检查项 ${passedChecks}/${totalChecks}` : ''}
          </p>
        </div>
        <div className="flex items-center gap-1.5">
          <Button
            variant="subtle"
            size="icon"
            onClick={() => copyText(result.finalText, '最终结果已复制')}
            title="复制最终结果"
            aria-label="复制最终结果"
          >
            <Copy className="h-3.5 w-3.5" />
          </Button>
          <Button
            variant="subtle"
            size="icon"
            onClick={downloadJson}
            title="下载 JSON"
            aria-label="下载 JSON"
          >
            <Download className="h-3.5 w-3.5" />
          </Button>
          <Link
            href={`/logs?run=${result.runId}`}
            className="inline-flex h-9 items-center gap-1.5 rounded-xl border border-border bg-surface-muted/60 px-3 text-xs text-foreground/80 transition hover:border-border-strong hover:bg-surface-muted hover:text-foreground"
          >
            <ExternalLink className="h-3.5 w-3.5" />
            日志
          </Link>
        </div>
      </div>

      <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
        {[
          { label: '端到端', value: formatMs(result.metrics.totalMs), icon: Clock },
          {
            label: '首答延迟',
            value: formatMs(result.metrics.firstAnswerMs),
            icon: Clock,
          },
          { label: 'Tokens', value: formatTokens(result.metrics.totalTokens), icon: FileJson },
          { label: '模型调用', value: String(result.metrics.modelCalls), icon: GitMerge },
        ].map((item) => (
          <div
            key={item.label}
            className="rounded-xl border border-border bg-surface-muted/60 px-3 py-2.5"
          >
            <div className="flex items-center gap-1.5 font-mono text-[9px] uppercase tracking-[0.14em] text-muted-foreground">
              <item.icon className="h-3 w-3" />
              {item.label}
            </div>
            <div className="mt-1 text-base font-semibold tracking-tight text-foreground">
              {item.value}
            </div>
          </div>
        ))}
      </div>

      <div className="flex flex-wrap items-center gap-1 rounded-xl border border-border bg-surface-muted/60 p-1">
        {[
          { id: 'final' as const, label: '最终结果' },
          { id: 'trace' as const, label: `调度时间线 ${result.trace.length}` },
          { id: 'answers' as const, label: `各模型原答 ${result.engineAnswers.length}` },
          { id: 'compliance' as const, label: `合规报告 ${hits}` },
          { id: 'raw' as const, label: '原始 JSON' },
        ].map((item) => (
          <button
            key={item.id}
            type="button"
            aria-pressed={tab === item.id}
            onClick={() => setTab(item.id)}
            className={cn(
              'rounded-lg px-3 py-1.5 text-xs font-medium transition',
              tab === item.id
                ? 'bg-card text-foreground shadow-[inset_0_0_0_1px_var(--border)]'
                : 'text-muted-foreground hover:text-foreground',
            )}
          >
            {item.label}
          </button>
        ))}
      </div>

      {tab === 'final' && (
        <div className="space-y-4">
          {result.status === 'blocked' && (
            <div className="flex items-start gap-2 rounded-xl border border-danger-border bg-danger-soft px-3.5 py-3 text-xs text-danger">
              <ShieldAlert className="mt-0.5 h-4 w-4 shrink-0" />
              <div>
                <div className="font-medium">合规策略已拦截本次输出</div>
                <p className="mt-1 leading-relaxed text-danger">
                  {result.finalText || '命中高危内容，未向用户展示原始输出。'}
                </p>
              </div>
            </div>
          )}

          {result.error && (
            <div className="flex items-start gap-2 rounded-xl border border-warning-border bg-warning-soft px-3.5 py-3 text-xs text-warning">
              <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
              <div>
                <div className="font-medium">{result.error.code}</div>
                <p className="mt-1 leading-relaxed text-warning">{result.error.message}</p>
              </div>
            </div>
          )}

          {result.finalText ? (
            <div className="rounded-xl border border-border bg-code p-4">
              <div className="mb-2 flex items-center justify-between gap-2">
                <span className="font-mono text-[10px] uppercase tracking-[0.18em] text-muted-foreground">
                  final output
                </span>
                <button
                  type="button"
                  onClick={() => copyText(result.finalText)}
                  className="inline-flex items-center gap-1 text-[11px] text-muted-foreground transition hover:text-foreground"
                >
                  <Copy className="h-3 w-3" />
                  复制
                </button>
              </div>
              <div
                className={cn(
                  'max-h-[420px] overflow-auto whitespace-pre-wrap break-words text-sm leading-7 text-code-foreground',
                  result.finalStructured ? 'font-mono text-xs leading-6' : '',
                )}
              >
                {result.finalText}
              </div>
            </div>
          ) : (
            <div className="rounded-xl border border-dashed border-border bg-surface-muted/60 px-4 py-8 text-center text-xs text-muted-foreground">
              本次运行没有产生可展示的最终文本。
            </div>
          )}

          {result.evaluation && (
            <div className="rounded-xl border border-border bg-surface-muted/60 p-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <ShieldCheck className="h-4 w-4 text-success" />
                  <span className="text-xs font-medium text-foreground">完成度检查</span>
                </div>
                <div className="flex items-center gap-2">
                  <span className="font-mono text-[10px] text-muted-foreground">
                    {passedChecks}/{totalChecks} 通过
                  </span>
                  <span className={cn('text-lg font-semibold', scoreTone(result.evaluation.score))}>
                    {result.evaluation.score}
                  </span>
                </div>
              </div>
              <div className="mt-3 grid gap-1.5 sm:grid-cols-2">
                {result.evaluation.checks.map((check) => (
                  <div
                    key={check.id}
                    className={cn(
                      'flex items-start gap-2 rounded-lg border px-2.5 py-2 text-[11px]',
                      check.passed
                        ? 'border-success-border bg-success-soft'
                        : check.critical
                          ? 'border-danger-border bg-danger-soft'
                          : 'border-warning-border bg-warning-soft',
                    )}
                  >
                    {check.passed ? (
                      <CheckCircle2 className="mt-0.5 h-3.5 w-3.5 shrink-0 text-success" />
                    ) : (
                      <XCircle className="mt-0.5 h-3.5 w-3.5 shrink-0 text-danger" />
                    )}
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <span className={check.passed ? 'text-foreground/80' : 'text-foreground'}>
                          {check.label}
                        </span>
                        {!check.critical && <Badge variant="slate">非关键</Badge>}
                      </div>
                      {check.detail && (
                        <p className="mt-0.5 break-words text-[10px] text-muted-foreground">
                          {check.detail}
                        </p>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}

          {result.notes.length > 0 && (
            <div className="rounded-xl border border-border bg-surface-muted/60 px-4 py-3">
              <div className="font-mono text-[10px] uppercase tracking-[0.16em] text-muted-foreground">
                orchestration notes
              </div>
              <ul className="mt-2 space-y-1.5">
                {result.notes.map((note) => (
                  <li key={note} className="flex items-start gap-2 text-[11px] leading-relaxed text-muted-foreground">
                    <span className="mt-1.5 h-1 w-1 shrink-0 rounded-full bg-info" />
                    {note}
                  </li>
                ))}
              </ul>
            </div>
          )}
        </div>
      )}

      {tab === 'trace' && (
        <div
          className="max-h-[560px] overflow-y-auto scrollbar-thin pr-1"
          tabIndex={0}
          role="region"
          aria-label="调度时间线滚动区域"
        >
          <TraceTimeline steps={result.trace} />
        </div>
      )}

      {tab === 'answers' && (
        <div className="space-y-2.5">
          {result.engineAnswers.length === 0 && (
            <div className="rounded-xl border border-dashed border-border bg-surface-muted/60 px-4 py-8 text-center text-xs text-muted-foreground">
              本次运行没有模型返回记录。
            </div>
          )}
          {result.engineAnswers.map((answer, index) => (
            <div
              key={`${answer.engineId}-${answer.role || 'model'}-${index}`}
              className="rounded-xl border border-border bg-surface-muted/60 p-3.5"
            >
              <div className="flex flex-wrap items-center gap-2">
                <span className="text-xs font-medium text-foreground">{answer.engineName}</span>
                <Badge variant={roleBadge(answer.role)}>{roleLabel(answer.role)}</Badge>
                {answer.accepted && <Badge variant="emerald">已采纳</Badge>}
                {answer.injected && <Badge variant="amber">injected</Badge>}
                {!answer.ok && answer.status === 'cancelled' && <Badge variant="slate">已取消</Badge>}
                {!answer.ok && answer.status !== 'cancelled' && <Badge variant="rose">失败</Badge>}
                <span className="font-mono text-[10px] text-muted-foreground">{answer.model}</span>
                <span className="ml-auto font-mono text-[10px] text-muted-foreground">
                  {answer.ok ? formatMs(answer.latencyMs) : answer.error || '—'}
                </span>
              </div>
              {answer.ok ? (
                <div className="mt-2.5 max-h-[320px] overflow-auto whitespace-pre-wrap break-words rounded-lg border border-border bg-code p-3 text-xs leading-6 text-code-foreground">
                  {answer.content}
                </div>
              ) : (
                <p className="mt-2 text-[11px] text-muted-foreground">
                  {answer.status === 'cancelled'
                    ? '竞速中已被取消，未产生最终内容。'
                    : answer.error || '调用失败。'}
                </p>
              )}
              {answer.usage && (
                <div className="mt-2 flex flex-wrap gap-x-3 gap-y-1 font-mono text-[10px] text-muted-foreground">
                  <span>prompt {formatNumber(answer.usage.promptTokens)}</span>
                  <span>completion {formatNumber(answer.usage.completionTokens)}</span>
                  <span>total {formatNumber(answer.usage.totalTokens)}</span>
                  {answer.usage.reasoningTokens ? (
                    <span>reasoning {formatNumber(answer.usage.reasoningTokens)}</span>
                  ) : null}
                </div>
              )}
            </div>
          ))}
        </div>
      )}

      {tab === 'compliance' && <CompliancePanel compliance={result.compliance} />}

      {tab === 'raw' && (
        <div className="rounded-xl border border-border bg-surface-muted/60 p-3">
          <div className="mb-2 flex items-center justify-between">
            <span className="font-mono text-[10px] uppercase tracking-[0.16em] text-muted-foreground">
              run payload
            </span>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => copyText(JSON.stringify(result, null, 2), 'JSON 已复制')}
                className="inline-flex items-center gap-1 text-[11px] text-muted-foreground transition hover:text-foreground"
              >
                <Copy className="h-3 w-3" />
                复制
              </button>
              <button
                type="button"
                onClick={downloadJson}
                className="inline-flex items-center gap-1 text-[11px] text-muted-foreground transition hover:text-foreground"
              >
                <Download className="h-3 w-3" />
                下载
              </button>
            </div>
          </div>
          <pre className="max-h-[480px] overflow-auto rounded-lg bg-code p-3 text-[10px] leading-5 text-code-foreground">
            {JSON.stringify(result, null, 2)}
          </pre>
        </div>
      )}

      <div className="flex flex-wrap items-center justify-between gap-3 border-t border-border pt-3">
        <div className="flex flex-wrap items-center gap-2 text-[11px] text-muted-foreground">
          <span>本次结果对你有帮助吗？</span>
          <button
            type="button"
            onClick={() => void submitFeedback('up')}
            disabled={feedbackPending || feedback !== null}
            className={cn(
              'inline-flex h-8 items-center gap-1.5 rounded-lg border px-2.5 transition',
              feedback === 'up'
                ? 'border-success-border bg-success-soft text-success'
                : 'border-border bg-surface-muted/60 text-muted-foreground hover:text-foreground',
            )}
          >
            <ThumbsUp className="h-3.5 w-3.5" />
            有用
          </button>
          <button
            type="button"
            onClick={() => void submitFeedback('down')}
            disabled={feedbackPending || feedback !== null}
            className={cn(
              'inline-flex h-8 items-center gap-1.5 rounded-lg border px-2.5 transition',
              feedback === 'down'
                ? 'border-danger-border bg-danger-soft text-danger'
                : 'border-border bg-surface-muted/60 text-muted-foreground hover:text-foreground',
            )}
          >
            <ThumbsDown className="h-3.5 w-3.5" />
            需改进
          </button>
        </div>
        <span className="font-mono text-[10px] uppercase tracking-[0.14em] text-muted-foreground">
          {statusLabel(result.status)} · {result.mode}
        </span>
      </div>
    </div>
  );
}
