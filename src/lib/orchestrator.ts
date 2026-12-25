import crypto from 'node:crypto';
import { analyzeCompliance } from './compliance';
import {
  getActiveEngines,
  getFuseEngines,
  getHedgeEngines,
  getJudgeEngine,
  getRoutePlan,
  getSingleEngine,
  type JudgeSelection,
  type RoutePlan,
} from './engines';
import { isCircuitOpen, recordFailure, recordSuccess } from './circuit';
import { callEngine, isRetryable, type CallModelOptions, type FaultInjection } from './providers';
import type {
  BusinessCase,
  CaseEvaluation,
  ChatMessage,
  CompliancePhaseResult,
  EngineAnswer,
  EngineConfig,
  FaultType,
  Mode,
  ModelCallResult,
  RunMetrics,
  RunResult,
  TraceStep,
  TraceStepStatus,
  TraceStepType,
} from './types';
import { parseJsonObject, validateCaseOutput } from './validators';

export interface RunOptions {
  caseDef: BusinessCase;
  input: string;
  mode: Mode;
  engineId?: string;
  fault?: FaultInjection;
  faultType?: FaultType;
  runId?: string;
  signal?: AbortSignal;
  onStep?: (step: TraceStep) => void;
}

export interface OrchestratorDeps {
  engines?: EngineConfig[];
  callModel?: typeof callEngine;
  judgeSelection?: JudgeSelection | null;
  now?: () => number;
  useCircuit?: boolean;
}

class TraceCollector {
  steps: TraceStep[] = [];
  private seq = 0;
  private onStep?: (step: TraceStep) => void;

  constructor(onStep?: (step: TraceStep) => void) {
    this.onStep = onStep;
  }

  start(partial: Omit<TraceStep, 'id' | 'seq' | 'timestamp'>): TraceStep {
    const step: TraceStep = {
      ...partial,
      id: crypto.randomUUID(),
      seq: ++this.seq,
      timestamp: new Date().toISOString(),
    };
    this.steps.push(step);
    this.emit(step);
    return step;
  }

  update(step: TraceStep, patch: Partial<TraceStep>): TraceStep {
    Object.assign(step, patch);
    this.emit(step);
    return step;
  }

  private emit(step: TraceStep): void {
    try {
      this.onStep?.(step);
    } catch {
      // The SSE stream may already be closed; the run should still finish.
    }
  }
}

interface FinalizedText {
  finalText: string;
  parsed?: unknown;
  acceptable: boolean;
  blocked: boolean;
  compliance: CompliancePhaseResult;
  evaluation: CaseEvaluation;
}

interface CandidateOutcome extends FinalizedText {
  engine: EngineConfig;
  result: ModelCallResult;
  answer?: EngineAnswer;
}

interface FinalSelection {
  status: 'success' | 'failed' | 'blocked';
  finalText: string;
  finalStructured?: unknown | null;
  complianceOutput?: CompliancePhaseResult | null;
  evaluation?: CaseEvaluation;
  winner?: string;
  judge?: RunResult['judge'];
  error?: { code: string; message: string };
}

interface RunContext {
  runId: string;
  caseDef: BusinessCase;
  safeInput: string;
  rawInputLength: number;
  mode: Mode;
  engines: EngineConfig[];
  callModel: typeof callEngine;
  useCircuit: boolean;
  judgeSelection?: JudgeSelection | null;
  fault?: FaultInjection;
  signal?: AbortSignal;
  collector: TraceCollector;
  engineAnswers: EngineAnswer[];
  notes: string[];
  startMs: number;
  now: () => number;
  firstAnswerMs?: number;
}

function blockedEvaluation(caseId: string, label: string, detail: string): CaseEvaluation {
  return {
    caseId,
    passed: false,
    checks: [
      {
        id: 'compliance_block',
        label,
        passed: false,
        critical: true,
        detail,
      },
    ],
    score: 0,
    passedChecks: 0,
    totalChecks: 1,
  };
}

function mapComplianceStatus(status: CompliancePhaseResult['status']): TraceStepStatus {
  if (status === 'pass') return 'ok';
  if (status === 'blocked') return 'blocked';
  return 'warn';
}

function syntheticFailure(
  engine: EngineConfig,
  code: string,
  message: string,
  role: ModelCallResult['role'],
): ModelCallResult {
  const now = Date.now();
  return {
    engineId: engine.id,
    engineName: engine.name,
    model: engine.model,
    ok: false,
    status: code === 'CANCELLED' ? 'cancelled' : code === 'TIMEOUT' ? 'timeout' : 'error',
    content: '',
    latencyMs: 0,
    startedAt: new Date(now).toISOString(),
    finishedAt: new Date(now).toISOString(),
    error: { code, message, injected: false },
    attempts: 0,
    role,
  };
}

function combineSignals(a?: AbortSignal, b?: AbortSignal): AbortSignal | undefined {
  if (!a) return b;
  if (!b) return a;
  const controller = new AbortController();
  const abort = () => controller.abort();
  if (a.aborted || b.aborted) {
    controller.abort();
  } else {
    a.addEventListener('abort', abort, { once: true });
    b.addEventListener('abort', abort, { once: true });
  }
  return controller.signal;
}

function sleepWithSignal(ms: number, signal?: AbortSignal): Promise<void> {
  return new Promise((resolve, reject) => {
    if (signal?.aborted) {
      reject(new DOMException('Aborted', 'AbortError'));
      return;
    }
    const timer = setTimeout(() => {
      signal?.removeEventListener('abort', onAbort);
      resolve();
    }, ms);
    const onAbort = () => {
      clearTimeout(timer);
      reject(new DOMException('Aborted', 'AbortError'));
    };
    signal?.addEventListener('abort', onAbort, { once: true });
  });
}

function recordAnswer(
  ctx: RunContext,
  result: ModelCallResult,
  accepted = false,
): EngineAnswer {
  const answer: EngineAnswer = {
    engineId: result.engineId,
    engineName: result.engineName,
    model: result.model,
    ok: result.ok,
    content: result.content,
    latencyMs: result.latencyMs,
    usage: result.usage,
    costCny: result.costCny,
    error: result.error?.message,
    role: result.role,
    accepted,
    status: result.status,
    injected: result.injected,
  };
  ctx.engineAnswers.push(answer);
  return answer;
}

function buildBaseMessages(ctx: RunContext): ChatMessage[] {
  return [
    { role: 'system', content: ctx.caseDef.systemPrompt },
    {
      role: 'user',
      content: ctx.caseDef.promptTemplate.replace(/\{\{input\}\}/g, () => ctx.safeInput),
    },
  ];
}

function finalizeText(
  ctx: RunContext,
  engine: EngineConfig,
  content: string,
  label: string,
): FinalizedText {
  const compliance = analyzeCompliance(content, 'output');
  const complianceStep = ctx.collector.start({
    type: 'compliance_output',
    title: `输出合规检查 · ${label}`,
    status: mapComplianceStatus(compliance.status),
    engineId: engine.id,
    engineName: engine.name,
    detail: compliance.notes.length ? compliance.notes.join('；') : '通过',
    data: {
      status: compliance.status,
      hits: compliance.hits,
    },
  });
  void complianceStep;

  if (compliance.status === 'blocked') {
    return {
      finalText: '',
      acceptable: false,
      blocked: true,
      compliance,
      evaluation: blockedEvaluation(
        ctx.caseDef.id,
        '输出通过合规检查',
        '输出命中高危内容，已拦截',
      ),
    };
  }

  let finalText = compliance.safeText;
  let parsed: unknown;
  let evaluation: CaseEvaluation;

  if (ctx.caseDef.requiresJson) {
    const parsedResult = parseJsonObject(finalText);
    if (parsedResult.ok) {
      parsed = parsedResult.value;
      finalText = JSON.stringify(parsedResult.value, null, 2);
    }
    evaluation = validateCaseOutput(ctx.caseDef, finalText);
    const jsonCheck = evaluation.checks.find((check) => check.id === 'json');
    const schemaCheck = evaluation.checks.find((check) => check.id === 'schema');
    const schemaPassed = Boolean(jsonCheck?.passed) && (schemaCheck ? schemaCheck.passed : true);
    const failedLabels = evaluation.checks
      .filter((check) => check.critical && !check.passed)
      .map((check) => check.label);
    ctx.collector.start({
      type: 'schema_check',
      title: `结构化校验 · ${label}`,
      status: schemaPassed ? 'ok' : 'error',
      engineId: engine.id,
      engineName: engine.name,
      detail: schemaPassed
        ? 'JSON 可解析，字段完整'
        : failedLabels.length
          ? `未通过：${failedLabels.join('、')}`
          : 'JSON 结构不合法',
      data: { schemaPassed, parsesAsJson: Boolean(parsedResult.ok) },
    });
    compliance.safeText = finalText;
    return {
      finalText,
      parsed,
      acceptable: evaluation.passed,
      blocked: false,
      compliance,
      evaluation,
    };
  }

  evaluation = validateCaseOutput(ctx.caseDef, finalText);
  return {
    finalText,
    acceptable: evaluation.passed,
    blocked: false,
    compliance,
    evaluation,
  };
}

function processCandidate(
  ctx: RunContext,
  engine: EngineConfig,
  result: ModelCallResult,
  answer?: EngineAnswer,
): CandidateOutcome {
  if (!result.ok) {
    return {
      engine,
      result,
      answer,
      finalText: '',
      acceptable: false,
      blocked: false,
      compliance: {
        phase: 'output',
        status: 'pass',
        hits: [],
        originalLength: 0,
        safeText: '',
        notes: ['模型未返回内容'],
      },
      evaluation: blockedEvaluation(ctx.caseDef.id, '模型返回有效内容', '上游调用失败'),
    };
  }

  const finalized = finalizeText(ctx, engine, result.content, engine.shortName);
  if (finalized.blocked && answer) {
    answer.content = '【内容已因合规策略隐藏】';
  }
  return {
    ...finalized,
    engine,
    result,
    answer,
  };
}

async function runStep(
  ctx: RunContext,
  engine: EngineConfig,
  messages: ChatMessage[],
  options: {
    role: ModelCallResult['role'];
    allowRetry?: boolean;
    controller?: AbortController;
    stepType?: TraceStepType;
    title: string;
    maxTokens?: number;
    temperature?: number;
    responseFormat?: CallModelOptions['responseFormat'];
  },
): Promise<ModelCallResult> {
  if (ctx.useCircuit && isCircuitOpen(engine.id)) {
    ctx.collector.start({
      type: 'system',
      title: `熔断跳过 · ${engine.name}`,
      status: 'warn',
      engineId: engine.id,
      engineName: engine.name,
      detail: '熔断器处于开启状态，本次跳过该引擎',
      data: { engineId: engine.id, circuit: 'open' },
    });
    ctx.notes.push(`${engine.shortName} 熔断开启，已跳过`);
    return syntheticFailure(engine, 'CIRCUIT_OPEN', '熔断器开启，跳过调用', options.role);
  }

  const signal = combineSignals(options.controller?.signal, ctx.signal);
  const maxAttempts = options.allowRetry ? 2 : 1;
  let lastResult: ModelCallResult | null = null;

  for (let attempt = 1; attempt <= maxAttempts; attempt += 1) {
    const step = ctx.collector.start({
      type: options.stepType || 'model_call',
      title: options.title,
      status: 'running',
      engineId: engine.id,
      engineName: engine.name,
      detail: `请求 ${engine.model}`,
      data: {
        model: engine.model,
        attempt,
        role: options.role,
        injected: ctx.fault?.type && ctx.fault.type !== 'none' && ctx.fault.engineId === engine.id,
      },
    });

    let result: ModelCallResult;
    try {
      result = await ctx.callModel(engine, messages, {
        signal,
        fault: ctx.fault,
        maxTokens: options.maxTokens ?? Math.max(ctx.caseDef.maxTokens, engine.maxTokens),
        temperature: options.temperature ?? 0.2,
        responseFormat:
          options.responseFormat ??
          (ctx.caseDef.requiresJson ? 'json_object' : undefined),
        role: options.role,
      });
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      result = syntheticFailure(engine, 'CALL_EXCEPTION', message, options.role);
    }
    lastResult = result;

    ctx.collector.update(step, {
      status: result.ok ? 'ok' : result.status === 'cancelled' ? 'cancelled' : 'error',
      latencyMs: result.latencyMs,
      detail: result.ok
        ? `完成，用时 ${result.latencyMs}ms`
        : `${result.error?.code || 'ERROR'}${result.error?.message ? ` · ${result.error.message}` : ''}`,
      data: {
        model: engine.model,
        attempt,
        role: options.role,
        injected: result.injected || step.data?.injected,
        usage: result.usage,
        finishReason: result.finishReason,
        httpStatus: result.httpStatus,
        costCny: result.costCny,
        providerAttempts: result.attempts,
      },
    });

    if (result.ok) {
      if (ctx.useCircuit) recordSuccess(engine.id);
      return result;
    }
    if (result.status === 'cancelled') {
      return result;
    }
    if (ctx.useCircuit && !result.injected) {
      recordFailure(engine.id, result.error?.code || 'UNKNOWN');
    }
    if (attempt < maxAttempts && isRetryable(result)) {
      ctx.collector.start({
        type: 'system',
        title: `重试 · ${engine.name}`,
        status: 'warn',
        engineId: engine.id,
        engineName: engine.name,
        detail: `${result.error?.code || 'TRANSIENT_ERROR'}，准备第 ${attempt + 1} 次尝试`,
        data: { attempt: attempt + 1, code: result.error?.code },
      });
      try {
        await sleepWithSignal(420 + Math.floor(Math.random() * 180), signal);
      } catch {
        return syntheticFailure(engine, 'CANCELLED', '请求已取消', options.role);
      }
      continue;
    }
    return result;
  }

  return lastResult || syntheticFailure(engine, 'UNKNOWN', '未知调用错误', options.role);
}

function addFallbackStep(
  ctx: RunContext,
  from: EngineConfig,
  to: EngineConfig,
  reason: string,
): void {
  ctx.collector.start({
    type: 'fallback',
    title: '自动切换',
    status: 'warn',
    engineId: to.id,
    engineName: to.name,
    detail: `${from.name} → ${to.name}${reason ? `（${reason}）` : ''}`,
    data: { from: from.id, to: to.id, reason },
  });
}

function bestOutcome(outcomes: CandidateOutcome[]): CandidateOutcome | null {
  if (outcomes.length === 0) return null;
  return [...outcomes].sort((a, b) => b.evaluation.score - a.evaluation.score)[0];
}

function outcomeSelection(
  outcome: CandidateOutcome,
  winnerOverride?: string,
  judge?: RunResult['judge'],
): FinalSelection {
  if (outcome.blocked) {
    return {
      status: 'blocked',
      finalText: '模型输出触发合规拦截，已阻断。',
      finalStructured: null,
      complianceOutput: outcome.compliance,
      evaluation: outcome.evaluation,
      winner: winnerOverride || outcome.engine.id,
      judge,
    };
  }
  return {
    status: outcome.evaluation.passed ? 'success' : 'failed',
    finalText: outcome.finalText,
    finalStructured: outcome.parsed ?? null,
    complianceOutput: outcome.compliance,
    evaluation: outcome.evaluation,
    winner: winnerOverride || outcome.engine.id,
    judge,
  };
}

function deepMerge(
  primary: unknown,
  secondary: unknown,
  path: string,
  conflicts: string[],
): unknown {
  if (Array.isArray(primary) || Array.isArray(secondary)) {
    const first = Array.isArray(primary) ? primary : [];
    const second = Array.isArray(secondary) ? secondary : [];
    const seen = new Map<string, unknown>();
    for (const item of [...first, ...second]) {
      const key = JSON.stringify(item);
      if (!seen.has(key)) seen.set(key, item);
    }
    return Array.from(seen.values());
  }
  if (
    primary &&
    typeof primary === 'object' &&
    !Array.isArray(primary) &&
    secondary &&
    typeof secondary === 'object' &&
    !Array.isArray(secondary)
  ) {
    const first = primary as Record<string, unknown>;
    const second = secondary as Record<string, unknown>;
    const result: Record<string, unknown> = {};
    const keys = new Set([...Object.keys(first), ...Object.keys(second)]);
    for (const key of keys) {
      if (key in first && key in second) {
        result[key] = deepMerge(first[key], second[key], `${path}.${key}`, conflicts);
      } else {
        result[key] = key in first ? first[key] : second[key];
      }
    }
    return result;
  }
  if (JSON.stringify(primary) !== JSON.stringify(secondary)) {
    conflicts.push(path);
  }
  return primary;
}

function buildRepairMessages(
  ctx: RunContext,
  badText: string,
  failedLabels: string,
): ChatMessage[] {
  return [
    {
      role: 'system',
      content: `${ctx.caseDef.systemPrompt}\n\n你现在的任务是修复输出。请保持原始任务要求，只输出合法的 JSON 对象，不要输出 Markdown 代码块或解释。`,
    },
    {
      role: 'user',
      content: `原始任务输入：\n${ctx.safeInput}\n\n上一次输出：\n${badText.slice(0, 3000)}\n\n未通过项：${failedLabels || 'JSON 结构校验失败'}\n\n请重新输出完整、合法的 JSON。`,
    },
  ];
}

async function repairStructured(
  ctx: RunContext,
  engine: EngineConfig,
  badOutcome: CandidateOutcome,
): Promise<CandidateOutcome | null> {
  const failedLabels =
    badOutcome.evaluation.checks
      .filter((check) => check.critical && !check.passed)
      .map((check) => check.label)
      .join('；') || 'JSON 结构校验失败';
  const messages = buildRepairMessages(
    ctx,
    badOutcome.finalText || badOutcome.result.content,
    failedLabels,
  );
  const result = await runStep(ctx, engine, messages, {
    role: 'repair',
    allowRetry: false,
    stepType: 'repair',
    title: `修复结构化输出 · ${engine.name}`,
    responseFormat: 'json_object',
    temperature: 0,
  });
  const answer = recordAnswer(ctx, result, false);
  if (!result.ok) {
    ctx.notes.push(`${engine.shortName} 结构化修复失败：${result.error?.code || 'ERROR'}`);
    return null;
  }
  const outcome = processCandidate(ctx, engine, result, answer);
  if (!outcome.acceptable) {
    ctx.notes.push(`${engine.shortName} 结构化修复后仍未通过校验`);
  }
  return outcome;
}

function buildIntegratorMessages(
  ctx: RunContext,
  candidates: CandidateOutcome[],
): ChatMessage[] {
  const candidateBlocks = candidates
    .map(
      (candidate, index) =>
        `候选 ${String.fromCharCode(65 + index)}（${candidate.engine.name}）：\n${candidate.finalText.slice(0, 6000)}`,
    )
    .join('\n\n');
  return [
    {
      role: 'system',
      content: `你是多模型协同融合器。你会收到同一任务的多份候选答案。请综合它们的优点，输出一份最终答案。
最终答案必须严格满足原始任务的全部格式、事实与合规要求。不要提及候选模型、评分、调度过程或“根据候选 A/B”。只输出最终答案本身。`,
    },
    {
      role: 'user',
      content: `原始任务要求：\n${ctx.caseDef.systemPrompt}\n\n任务输入：\n${ctx.safeInput}\n\n${candidateBlocks}\n\n请输出最终答案。`,
    },
  ];
}

async function runSingle(
  ctx: RunContext,
  engine: EngineConfig,
): Promise<FinalSelection> {
  const messages = buildBaseMessages(ctx);
  const result = await runStep(ctx, engine, messages, {
    role: 'single',
    allowRetry: false,
    title: `单模型调用 · ${engine.name}`,
  });
  const answer = recordAnswer(ctx, result, false);
  if (!result.ok) {
    ctx.notes.push(`单模型调用失败：${result.error?.code || 'ERROR'}`);
    return {
      status: 'failed',
      finalText: '',
      finalStructured: null,
      complianceOutput: null,
      error: {
        code: result.error?.code || 'MODEL_FAILED',
        message: result.error?.message || '模型调用失败',
      },
    };
  }
  const outcome = processCandidate(ctx, engine, result, answer);
  answer.accepted = outcome.acceptable;
  if (outcome.acceptable) {
    ctx.firstAnswerMs = ctx.now() - ctx.startMs;
  }
  if (outcome.blocked) {
    return outcomeSelection(outcome);
  }
  if (!outcome.acceptable) {
    ctx.notes.push('单模型基线输出未通过全部完成度检查');
  }
  return outcomeSelection(outcome);
}

async function runRoute(
  ctx: RunContext,
  plan: RoutePlan,
): Promise<FinalSelection> {
  const messages = buildBaseMessages(ctx);
  const chain = [plan.primary, ...plan.fallbacks];
  let best: CandidateOutcome | null = null;
  let blocked: CandidateOutcome | null = null;

  for (let index = 0; index < chain.length; index += 1) {
    const engine = chain[index];
    const result = await runStep(ctx, engine, messages, {
      role: 'candidate',
      allowRetry: true,
      title: `路由调用 · ${engine.name}`,
    });
    const answer = recordAnswer(ctx, result, false);
    const next = chain[index + 1];

    if (!result.ok) {
      ctx.notes.push(`${engine.shortName} 调用失败：${result.error?.code || 'ERROR'}`);
      if (next) addFallbackStep(ctx, engine, next, result.error?.code || '调用失败');
      continue;
    }

    let outcome = processCandidate(ctx, engine, result, answer);
    if (outcome.blocked) {
      blocked = blocked || outcome;
      if (next) addFallbackStep(ctx, engine, next, '输出合规拦截');
      continue;
    }

    if (!outcome.acceptable && ctx.caseDef.requiresJson) {
      const repaired = await repairStructured(ctx, engine, outcome);
      if (repaired && repaired.acceptable) {
        if (repaired.answer) repaired.answer.accepted = true;
        if (ctx.firstAnswerMs === undefined) ctx.firstAnswerMs = ctx.now() - ctx.startMs;
        ctx.notes.push(`主候选输出未通过校验，已由 ${engine.shortName} 修复`);
        return outcomeSelection(repaired);
      }
      if (repaired && !repaired.blocked) {
        const previousScore = outcome.evaluation.score;
        if (repaired.evaluation.score > previousScore) outcome = repaired;
      }
    }

    if (!best || outcome.evaluation.score > best.evaluation.score) {
      best = outcome;
    }

    if (outcome.acceptable) {
      if (outcome.answer) outcome.answer.accepted = true;
      if (ctx.firstAnswerMs === undefined) ctx.firstAnswerMs = ctx.now() - ctx.startMs;
      return outcomeSelection(outcome);
    }

    if (next) addFallbackStep(ctx, engine, next, '完成度检查未通过');
  }

  if (best) {
    if (best.answer) best.answer.accepted = true;
    ctx.notes.push('路由链未找到完全合格结果，返回检查得分最高的候选');
    return outcomeSelection(best);
  }
  if (blocked) {
    return outcomeSelection(blocked);
  }
  return {
    status: 'failed',
    finalText: '',
    finalStructured: null,
    complianceOutput: null,
    error: { code: 'ALL_ROUTE_ENGINES_FAILED', message: '自动路由链上的引擎全部调用失败' },
  };
}

async function runHedge(
  ctx: RunContext,
  candidates: EngineConfig[],
): Promise<FinalSelection> {
  const messages = buildBaseMessages(ctx);
  const controllers = new Map<string, AbortController>();
  const hedgeState: { winner: CandidateOutcome | null; announced: boolean } = {
    winner: null,
    announced: false,
  };
  const outcomes: CandidateOutcome[] = [];
  const blockedOutcomes: CandidateOutcome[] = [];

  const tasks = candidates.map(async (engine) => {
    const controller = new AbortController();
    controllers.set(engine.id, controller);
    const result = await runStep(ctx, engine, messages, {
      role: 'candidate',
      allowRetry: false,
      controller,
      title: `竞速调用 · ${engine.name}`,
    });
    const answer = recordAnswer(ctx, result, false);

    if (!result.ok) {
      if (result.status !== 'cancelled') {
        ctx.notes.push(`${engine.shortName} 竞速失败：${result.error?.code || 'ERROR'}`);
        ctx.collector.start({
          type: 'fallback',
          title: '竞速容错',
          status: 'warn',
          engineId: engine.id,
          engineName: engine.name,
          detail: `${engine.name} 失败，继续等待其他候选`,
          data: { from: engine.id, reason: result.error?.code || 'ERROR' },
        });
      }
      return;
    }

    const outcome = processCandidate(ctx, engine, result, answer);
    outcomes.push(outcome);
    if (outcome.blocked) {
      blockedOutcomes.push(outcome);
      return;
    }

    if (outcome.acceptable && !hedgeState.winner) {
      hedgeState.winner = outcome;
      ctx.firstAnswerMs = ctx.now() - ctx.startMs;
      for (const [id, candidateController] of controllers) {
        if (id !== engine.id && !candidateController.signal.aborted) {
          candidateController.abort();
        }
      }
      if (!hedgeState.announced) {
        hedgeState.announced = true;
        ctx.collector.start({
          type: 'hedge',
          title: '竞速胜出',
          status: 'ok',
          engineId: engine.id,
          engineName: engine.name,
          detail: `${engine.name} 首个通过校验，已取消其他候选`,
          data: { winner: engine.id, firstAnswerMs: ctx.firstAnswerMs },
        });
      }
    }
  });

  await Promise.allSettled(tasks);

  const finalWinner = hedgeState.winner;
  if (finalWinner) {
    if (finalWinner.answer) finalWinner.answer.accepted = true;
    ctx.notes.push(`竞速胜出：${finalWinner.engine.shortName}`);
    return outcomeSelection(finalWinner);
  }

  const safest = outcomes.filter((outcome) => !outcome.blocked);
  const best = bestOutcome(safest);
  if (best) {
    if (best.answer) best.answer.accepted = true;
    ctx.notes.push('竞速未找到完全合格结果，返回检查得分最高的候选');
    return outcomeSelection(best);
  }
  if (blockedOutcomes.length > 0) {
    return outcomeSelection(blockedOutcomes[0]);
  }
  return {
    status: 'failed',
    finalText: '',
    finalStructured: null,
    complianceOutput: null,
    error: { code: 'ALL_HEDGE_ENGINES_FAILED', message: '竞速并行中的所有引擎均调用失败' },
  };
}

async function runFuse(
  ctx: RunContext,
  candidates: EngineConfig[],
): Promise<FinalSelection> {
  const messages = buildBaseMessages(ctx);
  const outcomes: CandidateOutcome[] = [];

  await Promise.allSettled(
    candidates.map(async (engine) => {
      const result = await runStep(ctx, engine, messages, {
        role: 'candidate',
        allowRetry: false,
        title: `融合候选 · ${engine.name}`,
      });
      const answer = recordAnswer(ctx, result, false);
      if (!result.ok) {
        ctx.notes.push(`${engine.shortName} 融合候选失败：${result.error?.code || 'ERROR'}`);
        return;
      }
      const outcome = processCandidate(ctx, engine, result, answer);
      outcomes.push(outcome);
      if (outcome.acceptable && ctx.firstAnswerMs === undefined) {
        ctx.firstAnswerMs = ctx.now() - ctx.startMs;
      }
    }),
  );

  if (outcomes.length === 0) {
    return {
      status: 'failed',
      finalText: '',
      finalStructured: null,
      complianceOutput: null,
      error: { code: 'ALL_FUSE_ENGINES_FAILED', message: '融合模式下的候选引擎全部调用失败' },
    };
  }

  const blockedOutcomes = outcomes.filter((outcome) => outcome.blocked);
  const usable = outcomes.filter((outcome) => !outcome.blocked);
  if (usable.length === 0) {
    return outcomeSelection(blockedOutcomes[0]);
  }

  const valid = usable.filter((outcome) => outcome.acceptable);

  if (ctx.caseDef.requiresJson) {
    if (valid.length === 0) {
      const best = bestOutcome(usable);
      if (best) {
        const repaired = await repairStructured(ctx, best.engine, best);
        if (repaired && repaired.acceptable) {
          if (repaired.answer) repaired.answer.accepted = true;
          ctx.notes.push('融合候选均未通过校验，已由结构化修复挽救');
          return outcomeSelection(repaired);
        }
      }
      if (best) {
        if (best.answer) best.answer.accepted = true;
        ctx.notes.push('融合候选未通过完整校验，返回得分最高的候选');
        return outcomeSelection(best);
      }
    }

    if (valid.length === 1) {
      const only = valid[0];
      if (only.answer) only.answer.accepted = true;
      ctx.notes.push('仅一个融合候选通过校验，直接采用');
      return outcomeSelection(only);
    }

    const primary =
      valid.find((outcome) => outcome.engine.id === 'pro') || valid[0];
    let merged: unknown = primary.parsed;
    const conflicts: string[] = [];
    for (const candidate of valid) {
      if (candidate === primary) continue;
      merged = deepMerge(merged, candidate.parsed, 'root', conflicts);
    }
    const mergedText = JSON.stringify(merged, null, 2);
    ctx.collector.start({
      type: 'fuse',
      title: '结构化融合',
      status: 'ok',
      detail: `合并 ${valid.length} 份候选结果，发现 ${conflicts.length} 处字段分歧，标量字段优先采用 ${primary.engine.name}`,
      data: {
        candidates: valid.map((candidate) => candidate.engine.id),
        conflicts,
        primary: primary.engine.id,
      },
    });
    const finalized = finalizeText(ctx, primary.engine, mergedText, '融合结果');
    if (finalized.acceptable) {
      valid.forEach((candidate) => {
        if (candidate.answer) candidate.answer.accepted = true;
      });
      ctx.notes.push(`融合 ${valid.length} 份结构化候选：${valid.map((c) => c.engine.shortName).join(' + ')}`);
      return {
        status: finalized.evaluation.passed ? 'success' : 'failed',
        finalText: finalized.finalText,
        finalStructured: finalized.parsed ?? null,
        complianceOutput: finalized.compliance,
        evaluation: finalized.evaluation,
        winner: 'fuse(merge)',
      };
    }
    if (primary.answer) primary.answer.accepted = true;
    ctx.notes.push('融合结果未通过校验，回退到主候选');
    return outcomeSelection(primary);
  }

  if (valid.length === 0) {
    const best = bestOutcome(usable);
    if (best) {
      if (best.answer) best.answer.accepted = true;
      ctx.notes.push('融合候选未通过完整校验，返回得分最高的候选');
      return outcomeSelection(best);
    }
  }

  if (valid.length === 1) {
    const only = valid[0];
    if (only.answer) only.answer.accepted = true;
    ctx.notes.push('仅一个融合候选通过校验，直接采用');
    return outcomeSelection(only);
  }

  const judgeSelection =
    ctx.judgeSelection || getJudgeEngine(candidates, ctx.engines) || null;
  if (!judgeSelection) {
    const best = bestOutcome(valid) || bestOutcome(usable);
    if (best) {
      if (best.answer) best.answer.accepted = true;
      return outcomeSelection(best);
    }
    return {
      status: 'failed',
      finalText: '',
      finalStructured: null,
      complianceOutput: null,
      error: { code: 'NO_JUDGE_ENGINE', message: '没有可用于融合评审的模型' },
    };
  }

  const judge = judgeSelection.engine;
  const integratorMessages = buildIntegratorMessages(ctx, valid);
  const judgeResult = await runStep(ctx, judge, integratorMessages, {
    role: 'integrator',
    allowRetry: true,
    stepType: 'judge',
    title: `融合评审 · ${judge.name}`,
    responseFormat: 'text',
    temperature: 0.2,
  });
  const judgeAnswer = recordAnswer(ctx, judgeResult, false);

  if (judgeResult.ok) {
    const judgeOutcome = processCandidate(ctx, judge, judgeResult, judgeAnswer);
    if (judgeOutcome.acceptable) {
      judgeAnswer.accepted = true;
      valid.forEach((candidate) => {
        if (candidate.answer) candidate.answer.accepted = true;
      });
      if (judgeSelection.fallback) {
        ctx.notes.push(
          `配置的评委引擎 ${judgeSelection.configuredJudgeId || '—'} 不可用，已回退到 ${judge.name}`,
        );
      }
      if (judgeSelection.overlapsCandidates) {
        ctx.notes.push('融合评审模型与候选模型存在重叠，质量结论需结合客观指标判断');
      }
      ctx.notes.push(`融合评审：${valid.map((c) => c.engine.shortName).join(' + ')} → ${judge.shortName}`);
      return outcomeSelection(judgeOutcome, `fuse(${judge.id})`, {
        engineId: judge.id,
        engineName: judge.name,
        used: true,
        reason: '融合评审',
        latencyMs: judgeResult.latencyMs,
      });
    }
    ctx.notes.push('融合评审输出未通过校验，回退到最佳候选');
  } else {
    ctx.notes.push(`融合评审失败：${judgeResult.error?.code || 'ERROR'}`);
  }

  const fallback = bestOutcome(valid) || bestOutcome(usable);
  if (fallback) {
    if (fallback.answer) fallback.answer.accepted = true;
    ctx.notes.push('融合评审不可用，回退到最佳候选');
    return outcomeSelection(fallback, undefined, {
      engineId: judge.id,
      engineName: judge.name,
      used: false,
      reason: '融合评审失败，回退',
    });
  }
  return {
    status: 'failed',
    finalText: '',
    finalStructured: null,
    complianceOutput: null,
    error: { code: 'FUSE_FAILED', message: '融合流程未产生可用结果' },
  };
}

function buildMetrics(ctx: RunContext): RunMetrics {
  const totalMs = ctx.now() - ctx.startMs;
  const promptTokens = ctx.engineAnswers.reduce((sum, item) => sum + (item.usage?.promptTokens || 0), 0);
  const completionTokens = ctx.engineAnswers.reduce(
    (sum, item) => sum + (item.usage?.completionTokens || 0),
    0,
  );
  const reasoningTokens = ctx.engineAnswers.reduce(
    (sum, item) => sum + (item.usage?.reasoningTokens || 0),
    0,
  );
  const totalTokens = ctx.engineAnswers.reduce((sum, item) => sum + (item.usage?.totalTokens || 0), 0);
  const costs = ctx.engineAnswers
    .map((item) => item.costCny)
    .filter((value): value is number => typeof value === 'number');
  const costCny =
    ctx.engineAnswers.length > 0 && costs.length === ctx.engineAnswers.length
      ? Number(costs.reduce((sum, value) => sum + value, 0).toFixed(6))
      : null;
  return {
    totalMs,
    firstAnswerMs: ctx.firstAnswerMs,
    modelCalls: ctx.engineAnswers.length,
    promptTokens,
    completionTokens,
    totalTokens,
    reasoningTokens: reasoningTokens || undefined,
    costCny,
  };
}

function addResultStep(
  ctx: RunContext,
  status: RunResult['status'],
  finalText: string,
  winner: string | undefined,
  evaluation: CaseEvaluation | undefined,
): void {
  const stepStatus: TraceStepStatus =
    status === 'success' ? 'ok' : status === 'blocked' ? 'blocked' : finalText ? 'warn' : 'error';
  const title =
    status === 'success'
      ? '任务完成'
      : status === 'blocked'
        ? '合规拦截'
        : finalText
          ? '任务完成 · 检查未通过'
          : '任务失败';
  ctx.collector.start({
    type: 'result',
    title,
    status: stepStatus,
    detail: winner
      ? `胜出：${winner}${evaluation ? ` · 检查项 ${evaluation.passedChecks}/${evaluation.totalChecks}` : ''}`
      : evaluation
        ? `检查项 ${evaluation.passedChecks}/${evaluation.totalChecks}`
        : '未产生可用结果',
    data: {
      status,
      winner,
      passed: evaluation?.passed ?? false,
      score: evaluation?.score,
      totalMs: ctx.now() - ctx.startMs,
    },
  });
}

export async function runOrchestration(
  options: RunOptions,
  deps: OrchestratorDeps = {},
): Promise<RunResult> {
  const engines = deps.engines || getActiveEngines();
  const callModel = deps.callModel || callEngine;
  const now = deps.now || Date.now;
  const startMs = now();
  const runId =
    options.runId ||
    `run_${new Date(startMs).toISOString().replace(/[-:.TZ]/g, '').slice(0, 14)}_${crypto.randomUUID().slice(0, 8)}`;
  const collector = new TraceCollector(options.onStep);
  const inputCompliance = analyzeCompliance(options.input, 'input');
  const ctx: RunContext = {
    runId,
    caseDef: options.caseDef,
    safeInput: inputCompliance.safeText,
    rawInputLength: options.input.length,
    mode: options.mode,
    engines,
    callModel,
    useCircuit: deps.useCircuit ?? true,
    judgeSelection: deps.judgeSelection,
    fault: undefined,
    signal: options.signal,
    collector,
    engineAnswers: [],
    notes: [],
    startMs,
    now,
  };

  collector.start({
    type: 'input',
    title: '接收任务',
    status: 'ok',
    detail: `${options.caseDef.name} · 模式 ${options.mode}`,
    data: {
      caseId: options.caseDef.id,
      mode: options.mode,
      inputChars: options.input.length,
    },
  });

  collector.start({
    type: 'compliance_input',
    title: '输入合规检查',
    status: mapComplianceStatus(inputCompliance.status),
    detail: inputCompliance.notes.length
      ? inputCompliance.notes.join('；')
      : '通过',
    data: {
      status: inputCompliance.status,
      hits: inputCompliance.hits,
    },
  });

  if (inputCompliance.notes.length > 0) {
    ctx.notes.push(`输入合规：${inputCompliance.notes.join('；')}`);
  }

  if (inputCompliance.status === 'blocked') {
    const evaluation = blockedEvaluation(
      options.caseDef.id,
      '输入通过合规检查',
      '输入命中高危内容或提示词注入，已拦截',
    );
    const finalText = '输入包含高风险内容，已按合规策略拦截。请调整表述后重试。';
    addResultStep(ctx, 'blocked', finalText, undefined, evaluation);
    const metrics = buildMetrics(ctx);
    return {
      runId,
      caseId: options.caseDef.id,
      caseName: options.caseDef.name,
      mode: options.mode,
      engineId: options.engineId,
      fault: undefined,
      input: ctx.safeInput,
      rawInputLength: ctx.rawInputLength,
      status: 'blocked',
      finalText,
      finalStructured: null,
      engineAnswers: [],
      compliance: { input: inputCompliance, output: null },
      trace: collector.steps,
      metrics,
      evaluation,
      notes: ctx.notes,
      createdAt: new Date(startMs).toISOString(),
    };
  }

  if (engines.length === 0) {
    collector.start({
      type: 'error',
      title: '未配置可用模型',
      status: 'error',
      detail: '请在 .env.local 中配置 DEEPSEEK_API_KEY 或 QWEN_API_KEY / ZHIPU_API_KEY',
    });
    const finalText = '';
    addResultStep(ctx, 'failed', finalText, undefined, undefined);
    const metrics = buildMetrics(ctx);
    return {
      runId,
      caseId: options.caseDef.id,
      caseName: options.caseDef.name,
      mode: options.mode,
      engineId: options.engineId,
      input: ctx.safeInput,
      rawInputLength: ctx.rawInputLength,
      status: 'failed',
      finalText,
      finalStructured: null,
      engineAnswers: [],
      compliance: { input: inputCompliance, output: null },
      trace: collector.steps,
      metrics,
      notes: ctx.notes,
      createdAt: new Date(startMs).toISOString(),
      error: { code: 'NO_ENGINES', message: '未配置可用模型' },
    };
  }

  const singleEngine =
    options.mode === 'single' ? getSingleEngine(options.engineId, engines) : null;
  const routePlan = options.mode === 'route' ? getRoutePlan(options.caseDef, engines) : null;
  const hedgeEngines = options.mode === 'hedge' ? getHedgeEngines(engines) : [];
  const fuseEngines =
    options.mode === 'fuse'
      ? getFuseEngines(engines, !options.caseDef.requiresJson)
      : [];
  const candidateEngineIds = new Set(
    [
      ...(singleEngine ? [singleEngine.id] : []),
      ...(routePlan ? [routePlan.primary.id, ...routePlan.fallbacks.map((item) => item.id)] : []),
      ...hedgeEngines.map((item) => item.id),
      ...fuseEngines.map((item) => item.id),
    ].filter(Boolean),
  );

  const faultType = options.fault?.type || options.faultType || 'none';
  let faultTarget: string | undefined;
  if (faultType !== 'none') {
    if (options.fault?.engineId) faultTarget = options.fault.engineId;
    else if (options.mode === 'single' && singleEngine) faultTarget = singleEngine.id;
    else if (options.mode === 'route' && routePlan) faultTarget = routePlan.primary.id;
    else faultTarget =
      [...hedgeEngines, ...fuseEngines].find((engine) => engine.id === 'flash')?.id ||
      hedgeEngines[0]?.id ||
      fuseEngines[0]?.id;
    ctx.fault = { type: faultType, engineId: faultTarget };
    if (faultTarget) {
      ctx.notes.push(`故障注入：${faultType} → ${faultTarget}`);
      if (!candidateEngineIds.has(faultTarget)) {
        ctx.notes.push('故障注入目标不在本次候选链中，本次不会生效');
      }
    }
  }

  if (options.mode === 'single') {
    if (!singleEngine) {
      addResultStep(ctx, 'failed', '', undefined, undefined);
      return {
        runId,
        caseId: options.caseDef.id,
        caseName: options.caseDef.name,
        mode: options.mode,
        engineId: options.engineId,
        input: ctx.safeInput,
        rawInputLength: ctx.rawInputLength,
        status: 'failed',
        finalText: '',
        finalStructured: null,
        engineAnswers: [],
        compliance: { input: inputCompliance, output: null },
        trace: collector.steps,
        metrics: buildMetrics(ctx),
        notes: ctx.notes,
        createdAt: new Date(startMs).toISOString(),
        error: { code: 'NO_SINGLE_ENGINE', message: '没有可用的单模型引擎' },
      };
    }
    collector.start({
      type: 'route',
      title: '单模型基线',
      status: 'ok',
      detail: `直接调用 ${singleEngine.name}，不重试、不降级`,
      data: { engineId: singleEngine.id, role: 'baseline' },
    });
  } else if (options.mode === 'route') {
    if (!routePlan) {
      addResultStep(ctx, 'failed', '', undefined, undefined);
      return {
        runId,
        caseId: options.caseDef.id,
        caseName: options.caseDef.name,
        mode: options.mode,
        input: ctx.safeInput,
        rawInputLength: ctx.rawInputLength,
        status: 'failed',
        finalText: '',
        finalStructured: null,
        engineAnswers: [],
        compliance: { input: inputCompliance, output: null },
        trace: collector.steps,
        metrics: buildMetrics(ctx),
        notes: ctx.notes,
        createdAt: new Date(startMs).toISOString(),
        error: { code: 'NO_ROUTE_PLAN', message: '无法生成自动路由计划' },
      };
    }
    collector.start({
      type: 'route',
      title: '自动路由',
      status: 'ok',
      detail: routePlan.reason,
      data: {
        primary: routePlan.primary.id,
        fallbacks: routePlan.fallbacks.map((item) => item.id),
      },
    });
  } else if (options.mode === 'hedge') {
    collector.start({
      type: 'hedge',
      title: '竞速并行',
      status: 'ok',
      detail: `并发调用 ${hedgeEngines.map((item) => item.name).join(' + ')}，首个通过校验的结果胜出`,
      data: { candidates: hedgeEngines.map((item) => item.id) },
    });
  } else if (options.mode === 'fuse') {
    collector.start({
      type: 'fuse',
      title: '融合评审',
      status: 'ok',
      detail: `并发调用 ${fuseEngines.map((item) => item.name).join(' + ')}，按校验结果融合`,
      data: { candidates: fuseEngines.map((item) => item.id) },
    });
  }

  let selection: FinalSelection;
  try {
    if (options.mode === 'single' && singleEngine) {
      selection = await runSingle(ctx, singleEngine);
    } else if (options.mode === 'route' && routePlan) {
      selection = await runRoute(ctx, routePlan);
    } else if (options.mode === 'hedge') {
      selection = await runHedge(ctx, hedgeEngines);
    } else if (options.mode === 'fuse') {
      selection = await runFuse(ctx, fuseEngines);
    } else {
      selection = {
        status: 'failed',
        finalText: '',
        finalStructured: null,
        complianceOutput: null,
        error: { code: 'INVALID_MODE', message: '不支持的调度模式' },
      };
    }
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    collector.start({
      type: 'error',
      title: '调度异常',
      status: 'error',
      detail: message.slice(0, 300),
    });
    selection = {
      status: 'failed',
      finalText: '',
      finalStructured: null,
      complianceOutput: null,
      error: { code: 'ORCHESTRATION_EXCEPTION', message },
    };
  }

  if (selection.error) {
    ctx.notes.push(`错误：${selection.error.code} ${selection.error.message}`);
  }
  if (selection.judge) {
    ctx.notes.push(`融合评审模型：${selection.judge.engineName}`);
  }

  const finalText = selection.finalText || '';
  addResultStep(ctx, selection.status, finalText, selection.winner, selection.evaluation);
  const metrics = buildMetrics(ctx);
  const uniqueNotes = Array.from(new Set(ctx.notes));

  return {
    runId,
    caseId: options.caseDef.id,
    caseName: options.caseDef.name,
    mode: options.mode,
    engineId: options.mode === 'single' ? singleEngine?.id : undefined,
    fault:
      faultType === 'none'
        ? undefined
        : {
            type: faultType,
            engineId: faultTarget,
            resolvedEngineId: faultTarget,
          },
    input: ctx.safeInput,
    rawInputLength: ctx.rawInputLength,
    status: selection.status,
    finalText,
    finalStructured: selection.finalStructured ?? null,
    engineAnswers: ctx.engineAnswers,
    compliance: {
      input: inputCompliance,
      output: selection.complianceOutput ?? null,
    },
    trace: collector.steps,
    metrics,
    evaluation: selection.evaluation,
    winner: selection.winner,
    judge: selection.judge,
    notes: uniqueNotes,
    createdAt: new Date(startMs).toISOString(),
    error: selection.error,
  };
}

export { runStep, buildBaseMessages, finalizeText, addFallbackStep };
