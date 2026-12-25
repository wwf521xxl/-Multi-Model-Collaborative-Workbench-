import fs from 'node:fs';
import path from 'node:path';
import dotenv from 'dotenv';

dotenv.config({ path: path.resolve(process.cwd(), '.env.local'), quiet: true });

const datasetPath = path.resolve(process.cwd(), 'data', 'experiments.json');
const smokePath = path.resolve(process.cwd(), 'data', 'cross-vendor-smoke.json');
const outputPath = path.resolve(process.cwd(), 'docs', 'REPORT.md');
const baseUrl = (process.env.BASE_URL || 'http://localhost:3000').replace(/\/+$/, '');
const dataset = JSON.parse(fs.readFileSync(datasetPath, 'utf8'));
const smoke = fs.existsSync(smokePath) ? JSON.parse(fs.readFileSync(smokePath, 'utf8')) : null;

const fmtPercent = (value) => `${Math.round((value || 0) * 100)}%`;
const fmtMs = (value) => {
  if (value === null || value === undefined) return '—';
  if (value < 1000) return `${Math.round(value)}ms`;
  return `${(value / 1000).toFixed(1)}s`;
};
const fmtTokens = (value) => {
  if (value === null || value === undefined) return '—';
  if (value >= 1000) return `${(value / 1000).toFixed(1)}k`;
  return String(Math.round(value));
};
const fmtNumber = (value) => (value === null || value === undefined ? '—' : String(Math.round(value)));

function findRow(rows, variant) {
  return rows.find((row) => row.variant === variant);
}

function table(rows, { judge = false } = {}) {
  const header = `| 方案 | Runs | 完成率 | 检查项得分 | p95 延迟 | 平均 Token |${judge ? ' 评委抽检 |' : ''}`;
  const divider = `|---|---:|---:|---:|---:|---:|${judge ? '---:|' : ''}`;
  const lines = rows.map((row) => {
    const judgeText =
      row.judgeSamples > 0 && row.judgeScore !== null
        ? `${Math.round(row.judgeScore)}（${row.judgeSamples} 份）`
        : '—';
    return `| ${row.label} | ${row.runs} | ${fmtPercent(row.completionRate)} | ${fmtNumber(row.meanScore)} | ${fmtMs(row.p95LatencyMs)} | ${fmtTokens(row.meanTokens)} |${judge ? ` ${judgeText} |` : ''}`;
  });
  return [header, divider, ...lines].join('\n');
}

const normal = dataset.normal.overall;
const fault = dataset.fault.overall;
const tail = dataset.tail.overall;
const singlePro = findRow(normal, 'single_pro');
const singleFlash = findRow(normal, 'single_flash');
const route = findRow(normal, 'route');
const hedge = findRow(normal, 'hedge');
const fuse = findRow(normal, 'fuse');
const faultSingle = findRow(fault, 'single_pro');
const faultRoute = findRow(fault, 'route');
const faultHedge = findRow(fault, 'hedge');
const faultFuse = findRow(fault, 'fuse');
const tailSingle = findRow(tail, 'single_pro');
const tailHedge = findRow(tail, 'hedge');
const faultBest = Math.max(
  faultRoute?.completionRate ?? 0,
  faultHedge?.completionRate ?? 0,
  faultFuse?.completionRate ?? 0,
);
const tailDrop = tailSingle?.p95LatencyMs
  ? (tailSingle.p95LatencyMs - (tailHedge?.p95LatencyMs ?? tailSingle.p95LatencyMs)) /
    tailSingle.p95LatencyMs
  : 0;
const fuseTokenRatio = singlePro?.meanTokens ? (fuse?.meanTokens || 0) / singlePro.meanTokens : 0;
const judgeGap =
  fuse?.judgeScore !== null &&
  fuse?.judgeScore !== undefined &&
  singlePro?.judgeScore !== null &&
  singlePro?.judgeScore !== undefined
    ? fuse.judgeScore - singlePro.judgeScore
    : null;
const normalAllComplete = normal.every((row) => row.completionRate >= 1);
const faultEvidence = dataset.evidence.faultSwitchRunId;
const singleFaultEvidence = dataset.evidence.singleFaultRunId;
const complianceEvidence = dataset.evidence.complianceRunId;
const smokeEngineLabels = {
  flash: 'V4.1 Flash',
  pro: 'V4 Pro',
  qwen: 'Qwen Plus',
  glm: 'GLM-4 Flash',
};
const smokeLabelMap = {
  'single-qwen-copy': '单模型 Qwen（copy）',
  'hedge-copy': '竞速并行（copy）',
  'fuse-contract': '融合评审（contract）',
};
const smokeRows = (smoke?.runs || [])
  .map((run) => {
    const candidates = run.singleEngineId
      ? smokeEngineLabels[run.singleEngineId] || run.singleEngineId
      : (run.candidateIds || []).map((id) => smokeEngineLabels[id] || id).join(' + ');
    return `| ${smokeLabelMap[run.label] || run.label} | ${candidates} | ${run.status === 'success' ? '成功' : run.status} | ${fmtMs(run.totalMs)} | ${fmtTokens(run.totalTokens)} | ${run.evaluation ? run.evaluation.score : '—'} | ${(run.notes || []).join('；') || '—'} |`;
  })
  .join('\n');
const smokeTable = smokeRows
  ? `| 冒烟场景 | 实际候选 | 结果 | 端到端 | Tokens | 检查项 | 备注 |\n|---|---|---|---:|---:|---:|---|\n${smokeRows}`
  : '尚未生成跨供应商冒烟数据。';
const smokeSummary = smoke?.runs?.length
  ? `${smoke.runs.filter((run) => run.status === 'success').length}/${smoke.runs.length}`
  : null;

const normalFinding = normalAllComplete
  ? `正常场景下，所有变体的完成率均为 100%。差异主要出现在延迟、Token 与评委抽检分上：单模型 Pro 平均 ${fmtMs(singlePro?.meanLatencyMs)}、p95 ${fmtMs(singlePro?.p95LatencyMs)}；单模型 Flash 平均 ${fmtMs(singleFlash?.meanLatencyMs)}、p95 ${fmtMs(singleFlash?.p95LatencyMs)}；自动路由平均 ${fmtMs(route?.meanLatencyMs)}；竞速并行平均 ${fmtMs(hedge?.meanLatencyMs)}。单模型 Flash 是正常场景的最低延迟基线；多引擎的收益主要出现在主引擎（Pro）故障或变慢时，而不是无条件比单 Flash 更快。融合评审平均 Token 约为单模型 Pro 的 ${fuseTokenRatio ? fuseTokenRatio.toFixed(1) : '—'} 倍。`
  : `正常场景下，各变体完成率依次为：单模型 Pro ${fmtPercent(singlePro?.completionRate)}、单模型 Flash ${fmtPercent(singleFlash?.completionRate)}、自动路由 ${fmtPercent(route?.completionRate)}、竞速并行 ${fmtPercent(hedge?.completionRate)}、融合评审 ${fmtPercent(fuse?.completionRate)}。`;

const judgeFinding =
  judgeGap === null
    ? '评委抽检样本不足，无法比较正常场景的主观质量差异。'
    : judgeGap < 0
      ? `评委抽检分上，融合评审比单模型 Pro 低 ${Math.abs(Math.round(judgeGap))} 分（${Math.round(fuse?.judgeScore || 0)} vs ${Math.round(singlePro?.judgeScore || 0)}）。结合更高的 Token 与延迟，本次数据不支持“融合评审在正常场景稳定提升质量”的结论；它更适合作为高风险任务的深度模式，而不是默认模式。`
      : `评委抽检分上，融合评审比单模型 Pro 高 ${Math.round(judgeGap)} 分（${Math.round(fuse?.judgeScore || 0)} vs ${Math.round(singlePro?.judgeScore || 0)}）。但样本量小、评委与候选存在重叠，该结果只作方向性参考；融合仍需要付出更高的 Token 与延迟成本。`;

const hedgeNote =
  faultHedge && faultHedge.completionRate < 1
    ? '竞速并行在个别上游网络抖动下出现失败（说明并行不能消除所有网络故障）'
    : '竞速并行也保持了完整完成率';
const faultFinding = `向主引擎注入 1.5s 超时后，单模型 Pro 完成率为 ${fmtPercent(faultSingle?.completionRate)}；自动路由 ${fmtPercent(faultRoute?.completionRate)}、竞速并行 ${fmtPercent(faultHedge?.completionRate)}、融合评审 ${fmtPercent(faultFuse?.completionRate)}。单模型没有降级路径；自动路由与融合保持可用，${hedgeNote}。多引擎系统仍可通过候选或降级链生成结果，但并行不是万能的。`;

const tailFinding = `Pro 注入 2.5s 慢响应后，单模型 p95 为 ${fmtMs(tailSingle?.p95LatencyMs)}，竞速并行 p95 为 ${fmtMs(tailHedge?.p95LatencyMs)}，${tailDrop >= 0 ? `下降约 ${Math.round(tailDrop * 100)}%` : `上升约 ${Math.round(Math.abs(tailDrop) * 100)}%`}。代价是竞速会多调用一个模型，Token 成本更高。`;

const complianceFinding = `合规演练共 ${dataset.compliance.runs} 次运行，${dataset.compliance.inputHitRuns} 次触发输入敏感词命中，共 ${dataset.compliance.inputHits} 处；${dataset.compliance.outputRewriteRuns} 次触发输出侧命中，共 ${dataset.compliance.outputHits} 处。日志中保留了输入命中、改写、模型调用与输出复检的完整链路。`;

const screenshots = [
  ['工作台首页', 'artifacts/screenshots/home-full.png'],
  ['用例库', 'artifacts/screenshots/cases-full.png'],
  ['对比实验', 'artifacts/screenshots/compare-full.png'],
  ['对比报告', 'artifacts/screenshots/report-full.png'],
  ['调度日志', 'artifacts/screenshots/logs-full.png'],
  ['故障切换现场（验收截图）', 'artifacts/screenshots/failover-run.png'],
  ['敏感词合规现场（验收截图）', 'artifacts/screenshots/compliance-run.png'],
  ['故障切换日志（验收截图）', 'artifacts/screenshots/logs-failover.png'],
  ['公网链接实测', 'artifacts/screenshots/public-tunnelmole-run.png'],
  ['跨供应商竞速 trace', 'artifacts/screenshots/cross-vendor-hedge.png'],
  ['跨供应商融合 trace', 'artifacts/screenshots/cross-vendor-fuse.png'],
  ['访问控制门禁', 'artifacts/screenshots/access-gate.png'],
].filter(([, file]) => fs.existsSync(path.resolve(process.cwd(), file)));

const accessNote = process.env.DEMO_ACCESS_CODE?.trim()
  ? '> 访问控制：当前入口启用演示口令，口令请向维护者获取。  \n'
  : '';

const report = `# 多模型协同调度台：对比报告

> Assignment 0324 · 生成时间：${new Date(dataset.generatedAt).toLocaleString('zh-CN', { timeZone: 'Asia/Shanghai', hour12: false })}  
> 在线应用：${baseUrl}  
> 原始数据：[data/experiments.json](../data/experiments.json)  
> 应用内报告：${baseUrl}/report${accessNote ? `  \n${accessNote.trimEnd()}` : ''}

## 1. 结论先行

- **故障注入下的完成率**：单模型 Pro ${fmtPercent(faultSingle?.completionRate)} → 多引擎最优 ${fmtPercent(faultBest)}。${faultFinding}
- **尾延迟**：${tailFinding}
- **正常场景**：${normalFinding}
- **质量与成本**：${judgeFinding}
- **基线说明**：单模型 Flash 在正常场景延迟最低（平均 ${fmtMs(singleFlash?.meanLatencyMs)}）；本报告的多引擎收益主要发生在主引擎（Pro）故障/变慢与高风险任务交叉验证时，而不是无条件比单 Flash 更快。
- **合规链路**：${complianceFinding}
- **跨供应商冒烟**：${smokeSummary ? `当前部署已启用 Qwen Plus；跨供应商冒烟 ${smokeSummary} 成功（单模型 Qwen、Flash+Qwen 竞速、Pro+Flash+Qwen 融合）。` : '尚未生成跨供应商冒烟数据。'} 原始 83 次对比实验仍在仅 DeepSeek 双模型配置下采集，未用冒烟替代全量对照。

**产品结论**：默认用自动路由；弱网/尾延迟敏感用竞速并行；高风险、需要交叉验证的任务再用融合评审。融合评审不是默认模式，因为它在正常场景没有稳定质量增益，且成本与延迟更高。若业务只追求最低延迟，单 Flash 是强基线；多引擎的不可替代价值是故障切换与主引擎变慢时的可用性。

## 2. 测试设置

- 原始实验模型：${dataset.engines.map((engine) => `${engine.name}（${engine.model}）`).join(' + ')}。
- 当前模型池：DeepSeek V4.1 Flash / V4 Pro + Qwen Plus（GLM 可选）；原始 83 次实验在仅 DeepSeek 双模型时采集，跨供应商冒烟见第 6.5 节。
- 用例：电商上新文案与广告法合规、合同条款抽取与风险审阅、客服工单分流与安全回复；合规演练作为补充。
- 变体：单模型 Pro、单模型 Flash、自动路由、竞速并行、融合评审。
- 样本量：正常 ${dataset.sampleSizes.normal} 次/变体/用例；故障 ${dataset.sampleSizes.fault} 次；尾延迟 ${dataset.sampleSizes.tail} 次；合规 ${dataset.sampleSizes.compliance} 次。
- 完成率：由固定业务规则判定（格式、关键参数、JSON 字段、合规/安全回复），不是主观“看起来不错”。
- 检查项得分：规则通过比例；评委抽检：每个用例/变体的第 1 份正常样本由 Pro 评委评分，仅作参考。
- 基础设施重试：正常/尾延迟样本遇网络错误会重跑（不计作模型降级）；故障注入样本不重跑。

## 3. 正常场景

${table(normal, { judge: true })}

**观察**：${normalFinding}

## 4. 故障注入

注入方式：向单模型 Pro / 路由主引擎 / 竞速与融合的 Flash 候选注入 1.5s 超时。日志标记 \`injected=true\`。

${table(fault)}

**观察**：${faultFinding}

## 5. 尾延迟

注入方式：向 Pro 注入 2.5s 慢响应（不是错误），比较单模型与竞速并行的 p95。

${table(tail)}

**观察**：${tailFinding}

## 6. 合规演练

${complianceFinding}

## 6.5 跨供应商冒烟（Top 3）

当前部署已额外启用 Qwen Plus（阿里云）。以下真实调用验证 Qwen 适配器与跨供应商候选策略；原始数据见 [cross-vendor-smoke.json](../data/cross-vendor-smoke.json)，详细记录见 [CROSS_VENDOR_SMOKE.md](CROSS_VENDOR_SMOKE.md)。

${smokeTable}

**观察**：竞速并行当前候选为 V4.1 Flash + Qwen Plus；融合评审当前候选为 V4 Pro + V4.1 Flash + Qwen Plus。竞速中 Flash 被取消是 Qwen 先通过校验后的预期行为，不等同于调用失败。原始 83 次对比实验仍是双 DeepSeek 配置，未在启用 Qwen 后重跑全量对照。

## 7. 证据日志

| 证据 | 运行 ID | 说明 |
|---|---|---|
| 多引擎故障切换 | \`${faultEvidence || '—'}\` | [查看 trace](${baseUrl}/logs?run=${faultEvidence || ''}) |
| 单模型故障失败 | \`${singleFaultEvidence || '—'}\` | [查看 trace](${baseUrl}/logs?run=${singleFaultEvidence || ''}) |
| 敏感词合规演练 | \`${complianceEvidence || '—'}\` | [查看 trace](${baseUrl}/logs?run=${complianceEvidence || ''}) |

> 如果上述运行 ID 在部署环境中不存在，请把 \`data/workbench.sqlite\` 一并部署，或在目标环境重新运行 \`pnpm eval\`。

## 8. 截图

${screenshots.map(([label, file]) => `### ${label}\n\n![${label}](../${file})\n`).join('\n')}

## 9. 方法与局限

- 样本量较小（3/2/2/2），p95 在小样本下接近最大值；结论以工程可用性为主，不宣称统计显著性。
- 原始 83 次对比实验仅配置 DeepSeek V4.1 Flash / V4 Pro；当前部署已额外启用 Qwen Plus 并补充跨供应商冒烟，但全量实验尚未在跨供应商配置下重跑，跨供应商结果不替代全量对比。GLM 适配器保留但未配置。
- 故障为请求级注入，非真实上游故障；稳定、可复现，但不等同于生产故障分布。
- 评委模型为 Pro，与部分候选重叠；评委抽检分不作为唯一证据。
- 未配置计价，Token 是成本代理指标。
- 本地合规词表为演示级；生产建议接入云内容安全 API 与人工复核。

## 10. 复现

\`\`\`bash
cp .env.example .env.local
# 填写 DEEPSEEK_API_KEY / 可选 QWEN_API_KEY
pnpm install
pnpm eval
pnpm checkpoint
pnpm dev
# 打开 /、/compare、/logs、/report
\`\`\`

---

*本报告由 \`scripts/report.mjs\` 根据 \`data/experiments.json\` 生成；应用内 \`/report\` 页面展示同一份数据的可视化版本。*
`;

fs.mkdirSync(path.dirname(outputPath), { recursive: true });
fs.writeFileSync(outputPath, report, 'utf8');
console.log(`wrote ${outputPath}`);
