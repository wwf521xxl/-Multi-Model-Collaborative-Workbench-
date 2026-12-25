import type {
  ChatMessage,
  EngineConfig,
  FaultType,
  ModelCallResult,
  ModelUsage,
} from './types';
import { estimateCost } from './engines';

export interface FaultInjection {
  type: FaultType;
  engineId?: string;
  delayMs?: number;
}

export interface CallModelOptions {
  maxTokens?: number;
  temperature?: number;
  timeoutMs?: number;
  signal?: AbortSignal;
  fault?: FaultInjection;
  responseFormat?: 'json_object' | 'text';
  reasoningEffort?: 'low' | 'medium' | 'high' | 'max' | 'none';
  role?: ModelCallResult['role'];
}

function sleep(ms: number, signal?: AbortSignal): Promise<void> {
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

function errorResult(
  engine: EngineConfig,
  startedMs: number,
  startedAt: string,
  code: string,
  message: string,
  options: {
    status?: ModelCallResult['status'];
    httpStatus?: number;
    injected?: boolean;
    attempts?: number;
    role?: ModelCallResult['role'];
    usage?: ModelUsage;
  } = {},
): ModelCallResult {
  return {
    engineId: engine.id,
    engineName: engine.name,
    model: engine.model,
    ok: false,
    status: options.status || 'error',
    content: '',
    latencyMs: Date.now() - startedMs,
    startedAt,
    finishedAt: new Date().toISOString(),
    usage: options.usage,
    error: {
      code,
      message: message.slice(0, 600),
      status: options.httpStatus,
      injected: options.injected,
    },
    injected: options.injected,
    attempts: options.attempts || 1,
    role: options.role || 'candidate',
    httpStatus: options.httpStatus,
  };
}

function readErrorText(text: string): string {
  try {
    const parsed = JSON.parse(text) as { error?: { message?: string; code?: string } };
    return parsed.error?.message || parsed.error?.code || text.slice(0, 400);
  } catch {
    return text.slice(0, 400);
  }
}

function extractContent(message: unknown): string {
  if (!message || typeof message !== 'object') return '';
  const content = (message as { content?: unknown }).content;
  if (typeof content === 'string') return content;
  if (Array.isArray(content)) {
    return content
      .map((part) => {
        if (typeof part === 'string') return part;
        if (part && typeof part === 'object' && typeof (part as { text?: unknown }).text === 'string') {
          return (part as { text: string }).text;
        }
        return '';
      })
      .join('');
  }
  return '';
}

export async function callEngine(
  engine: EngineConfig,
  messages: ChatMessage[],
  options: CallModelOptions = {},
): Promise<ModelCallResult> {
  const startedMs = Date.now();
  const startedAt = new Date(startedMs).toISOString();
  const role = options.role || 'candidate';
  const fault = options.fault;

  if (!engine.apiKey) {
    return errorResult(engine, startedMs, startedAt, 'MISSING_API_KEY', `未配置 ${engine.name} 的 API Key`, {
      role,
    });
  }

  let injected = false;
  if (fault && fault.type !== 'none' && (!fault.engineId || fault.engineId === engine.id)) {
    injected = true;
    if (fault.type === 'slow') {
      try {
        await sleep(fault.delayMs ?? 2500, options.signal);
      } catch {
        return errorResult(engine, startedMs, startedAt, 'CANCELLED', '请求已取消', {
          status: 'cancelled',
          injected: true,
          role,
        });
      }
    } else if (fault.type === 'timeout') {
      try {
        await sleep(fault.delayMs ?? 1500, options.signal);
      } catch {
        return errorResult(engine, startedMs, startedAt, 'CANCELLED', '请求已取消', {
          status: 'cancelled',
          injected: true,
          role,
        });
      }
      return errorResult(engine, startedMs, startedAt, 'INJECTED_TIMEOUT', '演示注入：主引擎响应超时', {
        status: 'timeout',
        injected: true,
        role,
      });
    } else if (fault.type === 'rate_limit') {
      return errorResult(engine, startedMs, startedAt, 'INJECTED_429', '演示注入：上游返回 429 限流', {
        httpStatus: 429,
        injected: true,
        role,
      });
    } else if (fault.type === 'server_error') {
      return errorResult(engine, startedMs, startedAt, 'INJECTED_500', '演示注入：上游返回 500 服务错误', {
        httpStatus: 500,
        injected: true,
        role,
      });
    } else if (fault.type === 'invalid_key') {
      return errorResult(engine, startedMs, startedAt, 'INJECTED_401', '演示注入：API Key 无效', {
        httpStatus: 401,
        injected: true,
        role,
      });
    }
  }

  const controller = new AbortController();
  let timedOut = false;
  const timeoutMs = options.timeoutMs ?? engine.timeoutMs;
  const timer = setTimeout(() => {
    timedOut = true;
    controller.abort();
  }, timeoutMs);
  const onExternalAbort = () => controller.abort();
  if (options.signal) {
    if (options.signal.aborted) controller.abort();
    else options.signal.addEventListener('abort', onExternalAbort, { once: true });
  }

  const url = `${engine.baseUrl.replace(/\/+$/, '')}/chat/completions`;
  let attempts = 0;

  const requestOnce = async (useJsonFormat: boolean): Promise<Response> => {
    attempts += 1;
    const body: Record<string, unknown> = {
      model: engine.model,
      messages,
      stream: false,
      temperature: options.temperature ?? 0.2,
      max_tokens: options.maxTokens ?? engine.maxTokens,
    };
    const reasoningEffort =
      options.reasoningEffort ?? (process.env.REASONING_EFFORT as CallModelOptions['reasoningEffort']) ?? 'low';
    if (engine.vendor === 'DeepSeek' && reasoningEffort && reasoningEffort !== 'none') {
      body.reasoning_effort = reasoningEffort;
    }
    if (useJsonFormat) {
      body.response_format = { type: 'json_object' };
    }
    return fetch(url, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${engine.apiKey}`,
        'Content-Type': 'application/json',
        Accept: 'application/json',
      },
      body: JSON.stringify(body),
      signal: controller.signal,
    });
  };

  try {
    let useJsonFormat = options.responseFormat === 'json_object';
    let response = await requestOnce(useJsonFormat);

    if (!response.ok && response.status === 400 && useJsonFormat) {
      const firstText = await response.text();
      if (/response_format|json_object/i.test(firstText)) {
        useJsonFormat = false;
        response = await requestOnce(false);
      } else {
        return errorResult(engine, startedMs, startedAt, 'BAD_REQUEST', readErrorText(firstText), {
          httpStatus: 400,
          injected,
          attempts,
          role,
        });
      }
    }

    if (!response.ok) {
      const text = await response.text();
      const status = response.status;
      const code =
        status === 401 || status === 403
          ? 'UNAUTHORIZED'
          : status === 429
            ? 'RATE_LIMITED'
            : status >= 500
              ? `UPSTREAM_${status}`
              : `HTTP_${status}`;
      return errorResult(engine, startedMs, startedAt, code, readErrorText(text), {
        httpStatus: status,
        injected,
        attempts,
        role,
      });
    }

    const data = (await response.json()) as {
      choices?: Array<{
        message?: { content?: unknown };
        finish_reason?: string;
      }>;
      usage?: {
        prompt_tokens?: number;
        completion_tokens?: number;
        total_tokens?: number;
        completion_tokens_details?: { reasoning_tokens?: number };
      };
      error?: { message?: string };
    };

    if (data.error) {
      return errorResult(engine, startedMs, startedAt, 'UPSTREAM_ERROR', data.error.message || '上游返回错误', {
        injected,
        attempts,
        role,
      });
    }

    const content = extractContent(data.choices?.[0]?.message);
    const finishReason = data.choices?.[0]?.finish_reason;
    const usage: ModelUsage = {
      promptTokens: data.usage?.prompt_tokens ?? 0,
      completionTokens: data.usage?.completion_tokens ?? 0,
      totalTokens: data.usage?.total_tokens ?? 0,
      reasoningTokens: data.usage?.completion_tokens_details?.reasoning_tokens,
    };
    if (!content.trim()) {
      return errorResult(
        engine,
        startedMs,
        startedAt,
        finishReason === 'length' ? 'TRUNCATED_REASONING' : 'EMPTY_RESPONSE',
        finishReason === 'length' ? '模型在输出正文前已达到 token 上限' : '模型返回空内容',
        { injected, attempts, role, usage },
      );
    }

    return {
      engineId: engine.id,
      engineName: engine.name,
      model: engine.model,
      ok: true,
      status: 'ok',
      content,
      latencyMs: Date.now() - startedMs,
      startedAt,
      finishedAt: new Date().toISOString(),
      usage,
      costCny: estimateCost(engine, usage),
      injected,
      attempts,
      finishReason,
      role,
    };
  } catch (error) {
    const isAbort =
      (error instanceof Error && error.name === 'AbortError') || controller.signal.aborted;
    if (isAbort) {
      if (timedOut) {
        return errorResult(engine, startedMs, startedAt, 'TIMEOUT', `调用超过 ${timeoutMs}ms 超时`, {
          status: 'timeout',
          injected,
          attempts,
          role,
        });
      }
      return errorResult(engine, startedMs, startedAt, 'CANCELLED', '请求已取消', {
        status: 'cancelled',
        injected,
        attempts,
        role,
      });
    }
    let message = error instanceof Error ? error.message : String(error);
    if (error instanceof Error && error.cause instanceof Error) {
      message += `: ${error.cause.message}`;
    }
    return errorResult(engine, startedMs, startedAt, 'NETWORK_ERROR', message, {
      injected,
      attempts,
      role,
    });
  } finally {
    clearTimeout(timer);
    options.signal?.removeEventListener('abort', onExternalAbort);
  }
}

export function isRetryable(result: ModelCallResult): boolean {
  if (result.ok || result.status === 'cancelled') return false;
  if (result.injected) return false;
  const code = result.error?.code || '';
  return code === 'RATE_LIMITED' || code.startsWith('UPSTREAM_') || code === 'NETWORK_ERROR';
}
