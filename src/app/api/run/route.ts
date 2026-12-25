import { z } from 'zod';
import { analyzeCompliance } from '@/lib/compliance';
import {
  budgetDeniedMessage,
  estimateBudgetTokens,
  releaseReservation,
  reserveBudget,
} from '@/lib/budget';
import { CUSTOM_CASE, getCaseById } from '@/lib/cases';
import { saveRun } from '@/lib/db';
import { jsonResponse } from '@/lib/http';
import { runOrchestration } from '@/lib/orchestrator';
import { checkRateLimit, clientKeyFromRequest, rateLimitConfig } from '@/lib/rate-limit';
import type { FaultType, Mode, RunResult, Scenario } from '@/lib/types';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';
export const maxDuration = 180;

const requestSchema = z.object({
  caseId: z.string().default('copy'),
  input: z.string().optional(),
  mode: z.enum(['single', 'route', 'hedge', 'fuse']).default('route'),
  engineId: z.string().optional(),
  faultType: z
    .enum(['none', 'timeout', 'rate_limit', 'server_error', 'invalid_key', 'slow'])
    .default('none'),
  faultEngineId: z.string().optional(),
  scenario: z.enum(['normal', 'fault', 'tail', 'compliance']).optional(),
});

function maxInputChars(): number {
  const parsed = Number(process.env.MAX_INPUT_CHARS || 12000);
  return Number.isFinite(parsed) && parsed > 0 ? parsed : 12000;
}

function failedResult(params: {
  runId: string;
  caseId: string;
  caseName: string;
  mode: Mode;
  input: string;
  engineId?: string;
  faultType: FaultType;
  faultEngineId?: string;
  error: { code: string; message: string };
}): RunResult {
  const inputCompliance = analyzeCompliance(params.input, 'input');
  const now = new Date().toISOString();
  const trace = [
    {
      id: crypto.randomUUID(),
      seq: 1,
      timestamp: now,
      type: 'input' as const,
      title: '接收任务',
      status: 'ok' as const,
      detail: `${params.caseName} · 模式 ${params.mode}`,
    },
    {
      id: crypto.randomUUID(),
      seq: 2,
      timestamp: now,
      type: 'error' as const,
      title: '调度异常',
      status: 'error' as const,
      detail: params.error.message.slice(0, 300),
    },
    {
      id: crypto.randomUUID(),
      seq: 3,
      timestamp: now,
      type: 'result' as const,
      title: '任务失败',
      status: 'error' as const,
      detail: params.error.code,
    },
  ];
  return {
    runId: params.runId,
    caseId: params.caseId,
    caseName: params.caseName,
    mode: params.mode,
    engineId: params.engineId,
    fault:
      params.faultType === 'none'
        ? undefined
        : { type: params.faultType, engineId: params.faultEngineId },
    input: inputCompliance.safeText,
    rawInputLength: params.input.length,
    status: 'failed',
    finalText: '',
    finalStructured: null,
    engineAnswers: [],
    compliance: { input: inputCompliance, output: null },
    trace,
    metrics: {
      totalMs: 0,
      modelCalls: 0,
      promptTokens: 0,
      completionTokens: 0,
      totalTokens: 0,
    },
    notes: ['调度器异常，已记录失败事件'],
    createdAt: now,
    error: params.error,
  };
}

export async function POST(request: Request): Promise<Response> {
  let parsedBody: z.infer<typeof requestSchema>;
  try {
    parsedBody = requestSchema.parse(await request.json());
  } catch (error) {
    return jsonResponse(
      {
        error: 'INVALID_REQUEST',
        message: error instanceof Error ? error.message : '请求体不合法',
      },
      { status: 400 },
    );
  }

  const clientKey = clientKeyFromRequest(request);
  const limit = rateLimitConfig();
  const rate = checkRateLimit(`run:${clientKey}`, limit.limit, limit.windowMs);
  if (!rate.allowed) {
    return jsonResponse(
      {
        error: 'RATE_LIMITED',
        message: `请求过于频繁，请 ${Math.ceil(rate.retryAfterMs / 1000)} 秒后再试`,
      },
      {
        status: 429,
        headers: { 'Retry-After': String(Math.max(1, Math.ceil(rate.retryAfterMs / 1000))) },
      },
    );
  }

  const caseDef = parsedBody.caseId === 'custom' ? CUSTOM_CASE : getCaseById(parsedBody.caseId);
  if (!caseDef) {
    return jsonResponse({ error: 'CASE_NOT_FOUND', message: '用例不存在' }, { status: 404 });
  }

  const input = parsedBody.input?.trim() ? parsedBody.input : caseDef.defaultInput;
  if (!input.trim()) {
    return jsonResponse({ error: 'INPUT_REQUIRED', message: '请输入任务内容' }, { status: 400 });
  }
  if (input.length > maxInputChars()) {
    return jsonResponse(
      { error: 'INPUT_TOO_LONG', message: `输入不能超过 ${maxInputChars()} 个字符` },
      { status: 413 },
    );
  }

  const runId = `run_${Date.now().toString(36)}_${crypto.randomUUID().slice(0, 8)}`;
  let budget: ReturnType<typeof reserveBudget>;
  try {
    budget = reserveBudget(
      runId,
      estimateBudgetTokens(input.length, caseDef.maxTokens, parsedBody.mode),
    );
  } catch (error) {
    console.error('[api/run] budget reservation failed', error);
    return jsonResponse(
      { error: 'BUDGET_CHECK_FAILED', message: '预算检查暂时不可用，请稍后重试。' },
      { status: 503 },
    );
  }
  if (!budget.allowed) {
    return jsonResponse(
      {
        error: 'BUDGET_EXCEEDED',
        message: budgetDeniedMessage(budget),
        budget,
      },
      { status: 429 },
    );
  }
  const scenario: Scenario =
    parsedBody.faultType !== 'none'
      ? 'fault'
      : caseDef.id === 'compliance'
        ? 'compliance'
        : parsedBody.scenario || 'normal';

  const encoder = new TextEncoder();
  let closed = false;
  let heartbeat: ReturnType<typeof setInterval> | undefined;
  const runAbort = new AbortController();
  const abortRun = () => {
    if (!runAbort.signal.aborted) runAbort.abort();
  };
  if (request.signal.aborted) abortRun();
  else request.signal.addEventListener('abort', abortRun, { once: true });

  const stream = new ReadableStream<Uint8Array>({
    async start(controller) {
      const send = (payload: unknown): void => {
        if (closed) return;
        try {
          controller.enqueue(encoder.encode(`data: ${JSON.stringify(payload)}\n\n`));
        } catch {
          closed = true;
        }
      };

      send({
        type: 'start',
        runId,
        caseId: caseDef.id,
        caseName: caseDef.name,
        mode: parsedBody.mode,
        scenario,
        inputChars: input.length,
      });

      heartbeat = setInterval(() => {
        if (closed) return;
        try {
          controller.enqueue(encoder.encode(': ping\n\n'));
        } catch {
          closed = true;
        }
      }, 10_000);

      try {
        const result = await runOrchestration({
          caseDef,
          input,
          mode: parsedBody.mode,
          engineId: parsedBody.engineId,
          fault:
            parsedBody.faultType === 'none'
              ? undefined
              : { type: parsedBody.faultType, engineId: parsedBody.faultEngineId || undefined },
          runId,
          signal: runAbort.signal,
          onStep: (step) => send({ type: 'step', step }),
        });

        try {
          saveRun(result, scenario);
        } catch (error) {
          console.error('[saveRun] failed', error);
          send({
            type: 'warning',
            message: '本次结果已返回，但写入日志数据库失败。',
          });
        }

        send({ type: 'result', result });
        send({ type: 'done', runId, status: result.status });
      } catch (error) {
        const message = error instanceof Error ? error.message : String(error);
        console.error('[api/run] orchestration error', error);
        try {
          const failed = failedResult({
            runId,
            caseId: caseDef.id,
            caseName: caseDef.name,
            mode: parsedBody.mode,
            input,
            engineId: parsedBody.engineId,
            faultType: parsedBody.faultType,
            faultEngineId: parsedBody.faultEngineId,
            error: { code: 'ORCHESTRATION_EXCEPTION', message },
          });
          saveRun(failed, scenario);
        } catch (saveError) {
          console.error('[api/run] save failed result failed', saveError);
        }
        send({ type: 'error', message, runId });
        send({ type: 'done', runId, status: 'failed' });
      } finally {
        if (heartbeat) clearInterval(heartbeat);
        request.signal.removeEventListener('abort', abortRun);
        releaseReservation(runId);
        closed = true;
        try {
          controller.close();
        } catch {
          // already cancelled
        }
      }
    },
    cancel() {
      closed = true;
      if (heartbeat) clearInterval(heartbeat);
      request.signal.removeEventListener('abort', abortRun);
      abortRun();
    },
  });

  return new Response(stream, {
    headers: {
      'Content-Type': 'text/event-stream; charset=utf-8',
      'Cache-Control': 'no-cache, no-transform',
      Connection: 'keep-alive',
      'X-Accel-Buffering': 'no',
    },
  });
}
