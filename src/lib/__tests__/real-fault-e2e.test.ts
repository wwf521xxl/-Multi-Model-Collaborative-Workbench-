import http from 'node:http';
import { afterAll, afterEach, beforeAll, describe, expect, it } from 'vitest';
import { getCaseById } from '../cases';
import { isCircuitOpen, resetCircuit } from '../circuit';
import { runOrchestration } from '../orchestrator';
import type { EngineConfig, RunResult } from '../types';

const copyContent = `【标题】岚声 Luma 2 开放式蓝牙耳机
【卖点】
1. 单耳 5.8g，轻盈佩戴
2. 蓝牙 5.4，支持双设备连接
3. 最长 30 小时续航，IPX5 防水
【详情文案】
岚声 Luma 2 采用开放式设计，单耳仅 5.8g，通勤、跑步和办公都能舒适佩戴。蓝牙 5.4 连接稳定，支持双设备切换；IPX5 防水，最长 30 小时续航，适合全天使用，日常使用更省心。`;

type ModelBehavior = 'ok' | 'fail500' | 'rate429' | 'slow';

let baseUrl = '';
let server: http.Server;
const originalJudge = process.env.JUDGE_ENGINE;

const behaviors: Record<string, ModelBehavior> = {
  'mock-ok': 'ok',
  'mock-fail': 'fail500',
  'mock-429': 'rate429',
  'mock-slow': 'slow',
};

function engine(
  id: string,
  model: string,
  role: EngineConfig['role'],
  timeoutMs = 1200,
): EngineConfig {
  return {
    id,
    name: `Mock ${id}`,
    shortName: id,
    model,
    vendor: id === 'qwen' ? '阿里云' : 'DeepSeek',
    role,
    description: '',
    badge: '',
    accent: 'cyan',
    capabilities: [],
    baseUrl,
    apiKeyEnv: 'MOCK_API_KEY',
    apiKey: 'test-key',
    configured: true,
    maxTokens: 128,
    timeoutMs,
    priceInputPerM: null,
    priceOutputPerM: null,
  };
}

function makeEngines(overrides: Partial<Record<'flash' | 'pro' | 'qwen', string>> = {}): EngineConfig[] {
  return [
    engine('flash', overrides.flash || 'mock-ok', 'fast'),
    engine('pro', overrides.pro || 'mock-ok', 'quality'),
    engine('qwen', overrides.qwen || 'mock-ok', 'general'),
  ];
}

async function runCopy(
  engines: EngineConfig[],
  mode: 'single' | 'route' | 'hedge' | 'fuse' = 'route',
  engineId?: string,
): Promise<RunResult> {
  const caseDef = getCaseById('copy');
  if (!caseDef) throw new Error('copy case missing');
  return runOrchestration(
    { caseDef, input: caseDef.defaultInput, mode, engineId },
    { engines, useCircuit: true },
  );
}

beforeAll(async () => {
  process.env.JUDGE_ENGINE = 'qwen';
  server = http.createServer((request, response) => {
    let raw = '';
    request.on('data', (chunk) => {
      raw += chunk;
    });
    request.on('end', () => {
      let payload: { model?: string; response_format?: unknown } = {};
      try {
        payload = JSON.parse(raw) as { model?: string; response_format?: unknown };
      } catch {
        payload = {};
      }
      const model = payload.model || 'mock-ok';
      const behavior = behaviors[model] || 'ok';
      if (behavior === 'fail500') {
        response.writeHead(500, { 'Content-Type': 'application/json' });
        response.end(JSON.stringify({ error: { message: 'mock upstream 500' } }));
        return;
      }
      if (behavior === 'rate429') {
        response.writeHead(429, { 'Content-Type': 'application/json' });
        response.end(JSON.stringify({ error: { message: 'mock upstream 429' } }));
        return;
      }
      const finish = () => {
        response.writeHead(200, { 'Content-Type': 'application/json' });
        response.end(
          JSON.stringify({
            choices: [{ message: { content: copyContent }, finish_reason: 'stop' }],
            usage: { prompt_tokens: 80, completion_tokens: 120, total_tokens: 200 },
          }),
        );
      };
      if (behavior === 'slow') setTimeout(finish, 220);
      else finish();
    });
  });
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  const address = server.address();
  if (!address || typeof address === 'string') throw new Error('mock server failed');
  baseUrl = `http://127.0.0.1:${address.port}`;
});

afterEach(() => resetCircuit());

afterAll(async () => {
  resetCircuit();
  if (originalJudge === undefined) delete process.env.JUDGE_ENGINE;
  else process.env.JUDGE_ENGINE = originalJudge;
  await new Promise<void>((resolve, reject) =>
    server.close((error) => (error ? reject(error) : resolve())),
  );
});

describe('real HTTP fault end-to-end orchestration', () => {
  it('routes around a real upstream 500 without injected faults', async () => {
    const result = await runCopy(makeEngines({ flash: 'mock-fail', pro: 'mock-ok' }));
    const failed = result.engineAnswers.find((answer) => answer.engineId === 'flash');
    const succeeded = result.engineAnswers.find((answer) => answer.engineId === 'pro');
    expect(result.status).toBe('success');
    expect(failed?.ok).toBe(false);
    expect(failed?.error).toContain('500');
    expect(failed?.injected).toBe(false);
    expect(succeeded?.ok).toBe(true);
    expect(result.trace.some((step) => step.type === 'fallback')).toBe(true);
    expect(result.trace.some((step) => step.detail?.includes('UPSTREAM_500'))).toBe(true);
  });

  it('classifies a real 429 as RATE_LIMITED', async () => {
    const result = await runCopy(makeEngines({ flash: 'mock-429' }), 'single', 'flash');
    const answer = result.engineAnswers.find((item) => item.engineId === 'flash');
    expect(answer?.ok).toBe(false);
    expect(answer?.injected).toBe(false);
    expect(result.trace.some((step) => step.detail?.includes('RATE_LIMITED'))).toBe(true);
  });

  it('times out a slow upstream and returns TIMEOUT', async () => {
    const caseDef = getCaseById('copy');
    if (!caseDef) throw new Error('copy case missing');
    const engines = [engine('flash', 'mock-slow', 'fast', 50)];
    const result = await runOrchestration(
      { caseDef, input: caseDef.defaultInput, mode: 'single', engineId: 'flash' },
      { engines, useCircuit: true },
    );
    const answer = result.engineAnswers.find((item) => item.engineId === 'flash');
    expect(answer?.ok).toBe(false);
    expect(answer?.status).toBe('timeout');
    expect(result.trace.some((step) => step.detail?.includes('TIMEOUT'))).toBe(true);
  });

  it('keeps hedge available when one real candidate fails', async () => {
    const result = await runCopy(
      makeEngines({ flash: 'mock-fail', pro: 'mock-ok', qwen: 'mock-ok' }),
      'hedge',
    );
    const failed = result.engineAnswers.find((answer) => answer.engineId === 'flash');
    const succeeded = result.engineAnswers.find((answer) => answer.engineId === 'qwen');
    expect(result.status).toBe('success');
    expect(failed?.ok).toBe(false);
    expect(failed?.injected).toBe(false);
    expect(succeeded?.ok).toBe(true);
  });

  it('keeps fuse available when one real candidate fails', async () => {
    const result = await runCopy(
      makeEngines({ flash: 'mock-fail', pro: 'mock-ok', qwen: 'mock-ok' }),
      'fuse',
    );
    const failed = result.engineAnswers.find(
      (answer) => answer.engineId === 'flash' && answer.role === 'candidate',
    );
    expect(result.status).toBe('success');
    expect(failed?.ok).toBe(false);
    expect(failed?.injected).toBe(false);
    expect(result.engineAnswers.find((answer) => answer.engineId === 'pro')?.ok).toBe(true);
  });

  it('falls back to the best fuse candidate when the real judge call fails', async () => {
    const result = await runCopy(
      makeEngines({ flash: 'mock-ok', pro: 'mock-ok', qwen: 'mock-fail' }),
      'fuse',
    );
    expect(result.status).toBe('success');
    expect(result.notes.some((note) => note.includes('融合评审失败'))).toBe(true);
    expect(result.engineAnswers.every((answer) => answer.injected === false)).toBe(true);
    expect(result.engineAnswers.some((answer) => answer.engineId === 'qwen' && !answer.ok)).toBe(
      true,
    );
  });

  it('opens the circuit after repeated real failures and skips the failing engine', async () => {
    const engines = makeEngines({ flash: 'mock-fail', pro: 'mock-ok' });
    for (let i = 0; i < 3; i += 1) {
      await runCopy(engines, 'single', 'flash');
    }
    expect(isCircuitOpen('flash')).toBe(true);
    const result = await runCopy(engines);
    expect(result.status).toBe('success');
    expect(result.notes.some((note) => note.includes('熔断'))).toBe(true);
    expect(result.engineAnswers.find((answer) => answer.engineId === 'pro')?.ok).toBe(true);
  });
});
