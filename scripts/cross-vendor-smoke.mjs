import fs from 'node:fs';
import path from 'node:path';
import dotenv from 'dotenv';

dotenv.config({ path: path.resolve(process.cwd(), '.env.local'), quiet: true });

const base = (process.env.BASE_URL || 'http://localhost:3000').replace(/\/+$/, '');
const accessCode = (process.env.DEMO_ACCESS_CODE || '').trim();
const outFile = path.resolve(process.cwd(), 'data', 'cross-vendor-smoke.json');

const specs = [
  { label: 'single-qwen-copy', caseId: 'copy', mode: 'single', engineId: 'qwen', scenario: 'normal' },
  { label: 'hedge-copy', caseId: 'copy', mode: 'hedge', scenario: 'normal' },
  { label: 'fuse-contract', caseId: 'contract', mode: 'fuse', scenario: 'normal' },
];

async function login() {
  if (!accessCode) return '';
  const response = await fetch(`${base}/api/access`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ code: accessCode }),
  });
  if (!response.ok) throw new Error(`access login failed: HTTP ${response.status}`);
  const cookie = (response.headers.get('set-cookie') || '').split(';')[0];
  if (!cookie) throw new Error('access login did not return a cookie');
  return cookie;
}

function parseSse(text) {
  let result = null;
  let error = null;
  for (const chunk of text.split(/\r?\n\r?\n/)) {
    for (const line of chunk.split(/\r?\n/)) {
      if (!line.startsWith('data:')) continue;
      const raw = line.slice(5).trim();
      if (!raw) continue;
      try {
        const payload = JSON.parse(raw);
        if (payload.type === 'result') result = payload.result;
        if (payload.type === 'error') error = payload.message;
      } catch {
        // Ignore malformed heartbeat/partial frames.
      }
    }
  }
  if (!result) throw new Error(error || 'stream ended without a result');
  return result;
}

async function runSpec(spec, cookie) {
  const response = await fetch(`${base}/api/run`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      ...(cookie ? { Cookie: cookie } : {}),
    },
    body: JSON.stringify(spec),
  });
  if (!response.ok) {
    const text = await response.text();
    throw new Error(`${spec.label}: HTTP ${response.status} ${text.slice(0, 300)}`);
  }
  const result = parseSse(await response.text());
  const byRole = (role) =>
    result.engineAnswers
      .filter((answer) => answer.role === role)
      .map((answer) => answer.engineId);
  return {
    label: spec.label,
    request: spec,
    runId: result.runId,
    status: result.status,
    caseId: result.caseId,
    caseName: result.caseName,
    candidateIds: Array.from(
      new Set(
        result.engineAnswers
          .filter((answer) => answer.role !== 'integrator')
          .map((answer) => answer.engineId),
      ),
    ),
    singleEngineId: byRole('single')[0] || result.engineId || null,
    winner: result.winner || null,
    totalMs: result.metrics.totalMs,
    totalTokens: result.metrics.totalTokens,
    modelCalls: result.metrics.modelCalls,
    evaluation: result.evaluation
      ? { passed: result.evaluation.passed, score: result.evaluation.score }
      : null,
    engineAnswers: result.engineAnswers.map((answer) => ({
      engineId: answer.engineId,
      engineName: answer.engineName,
      role: answer.role,
      ok: answer.ok,
      status: answer.status,
      accepted: answer.accepted,
      latencyMs: answer.latencyMs,
      error: answer.error || null,
    })),
    notes: result.notes,
    error: result.error,
  };
}

async function health() {
  const response = await fetch(`${base}/api/health`);
  if (!response.ok) throw new Error(`health failed: HTTP ${response.status}`);
  const data = await response.json();
  return {
    time: data.time,
    engines: (data.engines || []).map((engine) => ({
      id: engine.id,
      name: engine.name,
      vendor: engine.vendor,
      model: engine.model,
      configured: engine.configured,
    })),
    budget: data.budget,
  };
}

async function main() {
  const healthBefore = await health();
  const cookie = await login();
  const runs = [];
  for (const spec of specs) {
    const started = Date.now();
    const summary = await runSpec(spec, cookie);
    runs.push(summary);
    console.log(
      `[smoke] ${spec.label} -> ${summary.status} candidates=${summary.candidateIds.join(',') || summary.singleEngineId} ${summary.totalMs}ms ${summary.totalTokens} tokens`,
    );
    void started;
  }
  const payload = {
    generatedAt: new Date().toISOString(),
    base,
    health: healthBefore,
    runs,
  };
  fs.mkdirSync(path.dirname(outFile), { recursive: true });
  fs.writeFileSync(outFile, `${JSON.stringify(payload, null, 2)}\n`);
  console.log(`[smoke] wrote ${outFile}`);
  const failed = runs.filter((run) => run.status !== 'success');
  if (failed.length > 0) process.exitCode = 1;
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
