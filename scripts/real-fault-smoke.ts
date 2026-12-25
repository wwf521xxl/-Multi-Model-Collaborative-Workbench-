import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import { callEngine } from '../src/lib/providers';
import type { EngineConfig } from '../src/lib/types';

type MockMode = 'rate_limit' | 'server_error' | 'timeout' | 'unauthorized';

let currentMode: MockMode = 'rate_limit';

function responseFor(mode: MockMode): { status: number; body: unknown } {
  if (mode === 'rate_limit') {
    return { status: 429, body: { error: { message: 'mock upstream: 429 rate limit', code: 'rate_limit' } } };
  }
  if (mode === 'server_error') {
    return { status: 500, body: { error: { message: 'mock upstream: 500 server error', code: 'server_error' } } };
  }
  if (mode === 'unauthorized') {
    return { status: 401, body: { error: { message: 'mock upstream: 401 unauthorized', code: 'unauthorized' } } };
  }
  return {
    status: 200,
    body: {
      choices: [{ message: { content: 'OK' }, finish_reason: 'stop' }],
      usage: { prompt_tokens: 1, completion_tokens: 1, total_tokens: 2 },
    },
  };
}

async function main() {
  const server = http.createServer((request, response) => {
    request.resume();
    request.on('end', () => {
      const mode = currentMode;
      if (mode === 'timeout') {
        setTimeout(() => {
          if (!response.destroyed) {
            response.writeHead(200, { 'Content-Type': 'application/json' });
            response.end(JSON.stringify(responseFor('timeout').body));
          }
        }, 600);
        return;
      }
      const payload = responseFor(mode);
      response.writeHead(payload.status, { 'Content-Type': 'application/json' });
      response.end(JSON.stringify(payload.body));
    });
  });

  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  const address = server.address();
  if (!address || typeof address === 'string') throw new Error('mock server failed to bind');
  const baseUrl = `http://127.0.0.1:${address.port}/v1`;

  const mockEngine: EngineConfig = {
    id: 'mock',
    name: 'Mock Upstream',
    shortName: 'Mock',
    model: 'mock-model',
    vendor: 'Mock',
    role: 'general',
    description: 'local fault-injection mock',
    badge: 'mock',
    accent: 'amber',
    capabilities: [],
    baseUrl,
    apiKeyEnv: 'MOCK_API_KEY',
    apiKey: 'mock-key',
    configured: true,
    maxTokens: 32,
    timeoutMs: 150,
    priceInputPerM: null,
    priceOutputPerM: null,
  };

  const cases: Array<{ scenario: MockMode; label: string }> = [
    { scenario: 'rate_limit', label: 'real-http-429' },
    { scenario: 'server_error', label: 'real-http-500' },
    { scenario: 'timeout', label: 'real-timeout' },
    { scenario: 'unauthorized', label: 'real-http-401' },
  ];
  const results = [];
  for (const item of cases) {
    currentMode = item.scenario;
    const result = await callEngine(mockEngine, [{ role: 'user', content: '只回复 OK' }], {
      maxTokens: 8,
      temperature: 0,
      timeoutMs: 150,
    });
    results.push({
      scenario: item.label,
      ok: result.ok,
      status: result.status,
      errorCode: result.error?.code || null,
      httpStatus: result.httpStatus || null,
      injected: Boolean(result.injected),
      latencyMs: result.latencyMs,
      attempts: result.attempts,
      message: result.error?.message || null,
    });
  }

  await new Promise((resolve) => setTimeout(resolve, 700));
  server.close();

  const payload = {
    generatedAt: new Date().toISOString(),
    note: 'Local mock upstream returns real HTTP 429/500/401 and a slow response; no orchestrator fault was injected.',
    baseUrl,
    results,
  };
  const outFile = path.resolve(process.cwd(), 'data', 'real-fault-smoke.json');
  fs.mkdirSync(path.dirname(outFile), { recursive: true });
  fs.writeFileSync(outFile, `${JSON.stringify(payload, null, 2)}\n`);
  console.log(JSON.stringify(results, null, 2));
  console.log(`[real-fault] wrote ${outFile}`);
  if (results.some((result) => result.ok || result.injected)) process.exitCode = 1;
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
