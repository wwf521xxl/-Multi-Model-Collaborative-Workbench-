import http from 'node:http';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { getBudgetStatus } from '../budget';
import { closeDb } from '../db';
import { POST } from '../../app/api/run/route';

let baseUrl = '';
let server: http.Server;
let aborted = false;
let requestStartedResolve: (() => void) | undefined;
let abortedResolve: (() => void) | undefined;
let requestStarted: Promise<void>;
let requestAborted: Promise<void>;

const keys = [
  'DATABASE_PATH',
  'DEEPSEEK_API_KEY',
  'DEEPSEEK_BASE_URL',
  'QWEN_API_KEY',
  'QWEN_BASE_URL',
  'DAILY_RUN_LIMIT',
  'DAILY_TOKEN_LIMIT',
] as const;
const original = Object.fromEntries(keys.map((key) => [key, process.env[key]]));

beforeAll(async () => {
  server = http.createServer((request, response) => {
    requestStartedResolve?.();
    const markAborted = () => {
      aborted = true;
      abortedResolve?.();
    };
    request.on('aborted', markAborted);
    request.on('close', () => {
      if (!request.complete) markAborted();
    });
    response.on('close', () => {
      if (!response.writableEnded) markAborted();
    });
    request.resume();
    request.on('end', () => {
      const timer = setTimeout(() => {
        if (response.destroyed) return;
        response.writeHead(200, { 'Content-Type': 'application/json' });
        response.end(
          JSON.stringify({
            choices: [{ message: { content: 'slow mock response' }, finish_reason: 'stop' }],
            usage: { prompt_tokens: 1, completion_tokens: 1, total_tokens: 2 },
          }),
        );
      }, 900);
      response.on('close', () => clearTimeout(timer));
    });
  });
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  const address = server.address();
  if (!address || typeof address === 'string') throw new Error('mock server failed');
  baseUrl = `http://127.0.0.1:${address.port}`;
});

beforeEach(() => {
  closeDb();
  aborted = false;
  requestStarted = new Promise<void>((resolve) => {
    requestStartedResolve = resolve;
  });
  requestAborted = new Promise<void>((resolve) => {
    abortedResolve = resolve;
  });
  process.env.DATABASE_PATH = ':memory:';
  process.env.DEEPSEEK_API_KEY = 'test-deepseek';
  process.env.DEEPSEEK_BASE_URL = baseUrl;
  process.env.QWEN_API_KEY = 'test-qwen';
  process.env.QWEN_BASE_URL = baseUrl;
  process.env.DAILY_RUN_LIMIT = '0';
  process.env.DAILY_TOKEN_LIMIT = '0';
});

afterEach(() => {
  closeDb();
  for (const key of keys) {
    if (original[key] === undefined) delete process.env[key];
    else process.env[key] = original[key];
  }
});

afterAll(async () => {
  await new Promise<void>((resolve, reject) =>
    server.close((error) => (error ? reject(error) : resolve())),
  );
});

describe('/api/run stream cancellation', () => {
  it('aborts the in-flight provider request when the SSE reader cancels', async () => {
    const response = await POST(
      new Request('http://localhost/api/run', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ caseId: 'copy', mode: 'route' }),
      }),
    );
    expect(response.status).toBe(200);
    const reader = response.body?.getReader();
    if (!reader) throw new Error('run stream missing');
    const first = await reader.read();
    expect(new TextDecoder().decode(first.value)).toContain('"type":"start"');

    await Promise.race([
      requestStarted,
      new Promise((_, reject) => setTimeout(() => reject(new Error('provider not reached')), 3000)),
    ]);
    await reader.cancel();

    await Promise.race([
      requestAborted,
      new Promise((_, reject) => setTimeout(() => reject(new Error('provider request not aborted')), 3000)),
    ]);
    expect(aborted).toBe(true);

    await new Promise((resolve) => setTimeout(resolve, 200));
    expect(getBudgetStatus().reservedRuns).toBe(0);
  });
});
