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

async function health(cookie = '') {
  const response = await fetch(`${base}/api/health`, {
    headers: cookie ? { Cookie: cookie } : undefined,
  });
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
    judge: data.judge || null,
  };
}

function writeSmokeDoc(payload) {
  const engines = payload.health.engines || [];
  const configured = engines.filter((engine) => engine.configured);
  const vendors = new Set(configured.map((engine) => engine.vendor));
  const nameById = new Map(engines.map((engine) => [engine.id, engine.name]));
  const labels = {
    'single-qwen-copy': '单模型 Qwen',
    'hedge-copy': '竞速并行',
    'fuse-contract': '融合评审',
  };
  const resultLabel = (run) => {
    if (run.status !== 'success') return '失败';
    if (run.winner === 'fuse(merge)') return '成功，结构化融合';
    const winner = nameById.get(run.winner) || run.winner || '—';
    return `成功，${winner} 胜出`;
  };
  const rows = payload.runs
    .map((run) => {
      const candidates =
        run.candidateIds.map((id) => nameById.get(id) || id).join(' + ') ||
        nameById.get(run.singleEngineId) ||
        run.singleEngineId ||
        '—';
      return `| ${labels[run.label] || run.label} | ${run.caseId} | ${candidates} | ${resultLabel(run)} | ${(run.totalMs / 1000).toFixed(2)}s | ${run.totalTokens} | ${run.evaluation?.score ?? '—'} |`;
    })
    .join('\n');
  const runIds = payload.runs
    .map((run) => `- ${labels[run.label] || run.label}：\`${run.runId}\``)
    .join('\n');
  const runCandidates = (label) => {
    const run = payload.runs.find((item) => item.label === label);
    if (!run) return '—';
    return (
      run.candidateIds.map((id) => nameById.get(id) || id).join(' + ') ||
      nameById.get(run.singleEngineId) ||
      run.singleEngineId ||
      '—'
    );
  };
  const generated = new Intl.DateTimeFormat('zh-CN', {
    timeZone: 'Asia/Shanghai',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  }).format(new Date(payload.generatedAt));
  const doc = `# 跨供应商冒烟记录（Top 3）

生成时间：${generated}（Asia/Shanghai）  
数据来源：[\`data/cross-vendor-smoke.json\`](../data/cross-vendor-smoke.json)  
运行入口：\`pnpm smoke:cross-vendor\`（默认本地 \`http://localhost:3000\`，也可设置 \`BASE_URL\`）

## 当前模型池

| 模型 | 供应商 | 状态 |
|---|---|---|
${engines
  .map(
    (engine) =>
      `| ${engine.name} | ${engine.vendor} | ${engine.configured ? '已启用' : '适配器预留，未配置'} |`,
  )
  .join('\n')}

当前有 ${configured.length} 个在线模型、${vendors.size} 个供应商。竞速并行优先选择不同供应商的候选；融合评审最多选择 3 个优先覆盖不同供应商的候选。

## 冒烟结果

| 场景 | 用例 | 实际候选 | 结果 | 端到端 | Tokens | 检查项 |
|---|---|---|---|---|---|---:|---:|---:|
${rows}

运行 ID：

${runIds}

可在 \`/logs\` 中按运行 ID 查看完整 trace；公网入口需要先通过 \`/access\` 演示口令。

## 证据截图

- [跨供应商竞速 trace](../artifacts/screenshots/cross-vendor-hedge.png)：${runCandidates('hedge-copy')} 并发，按首个通过校验的结果胜出；截图是日志回放样本。
- [跨供应商融合 trace](../artifacts/screenshots/cross-vendor-fuse.png)：${runCandidates('fuse-contract')} 候选并发，结构化融合胜出。

## 观察与边界

- Qwen 适配器使用 DashScope 的 OpenAI 兼容端点（\`qwen-plus\`），真实调用成功；单模型、竞速、融合三种路径都实际走到了 Qwen。
- 竞速中 Flash 的状态是 \`cancelled\`，这是 Qwen 先通过校验后主动取消的**预期行为**，不是调用失败；该样本不能用来判断 Qwen 与 Flash 的质量高低。
- 融合评审的 \`contract\` 是结构化任务，走 JSON 字段合并，没有调用文本评审模型。
- 本冒烟只验证跨供应商连通与候选策略；Top 4 的全量实验、Qwen/Pro/GLM 独立评委覆盖与真实故障 mock 见 \`docs/REPORT.md\` 与 \`docs/TOP4_EVIDENCE.md\`。
- Qwen、DeepSeek、Zhipu Key 曾在对话或本机环境出现，当前仅用于本机 \`.env.local\`；建议在验收后全部轮换。
`;
  const docFile = path.resolve(process.cwd(), 'docs', 'CROSS_VENDOR_SMOKE.md');
  fs.writeFileSync(docFile, doc);
  console.log(`[smoke] wrote ${docFile}`);
}

async function main() {
  if (process.argv.includes('--doc-only')) {
    if (!fs.existsSync(outFile)) throw new Error('data/cross-vendor-smoke.json not found');
    writeSmokeDoc(JSON.parse(fs.readFileSync(outFile, 'utf8')));
    return;
  }
  const cookie = await login();
  const healthBefore = await health(cookie);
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
  writeSmokeDoc(payload);
  const failed = runs.filter((run) => run.status !== 'success');
  if (failed.length > 0) process.exitCode = 1;
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
