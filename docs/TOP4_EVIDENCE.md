# Top 4 证据补强记录

本轮围绕四个可信度缺口做补强：

1. **样本扩展**：正常 5 次/变体/用例、故障 3 次/变体/用例、尾延迟 3 次/变体/用例、合规 2 次；
2. **单 Flash 基线**：故障与尾延迟场景新增 `single_flash`；
3. **独立评委**：首选 `JUDGE_ENGINE=qwen`；如果首评委是该次候选，则自动回退到独立 active engine，仍重叠时跳过抽检；
4. **真实上游故障 mock**：本地 HTTP 上游返回真实 429/500/401 与超时，`injected=false`。

数据文件：

- 全量实验：[`data/experiments.json`](../data/experiments.json)
- 真实故障 mock：[`data/real-fault-smoke.json`](../data/real-fault-smoke.json)
- 跨供应商冒烟：[`data/cross-vendor-smoke.json`](../data/cross-vendor-smoke.json)

## 1. 样本与基线

- 本轮生成记录：**149 条** = 正常 75（3 用例 × 5 变体 × 5 次）+ 故障 45（3 × 5 × 3）+ 尾延迟 27（3 × 3 × 3）+ 合规 2。
- 故障新增 `single_flash`；故障表现与单 Pro 一样没有降级路径（注入超时后会失败），表中作为并列基线展示。
- 尾延迟新增 `single_flash`（向 Flash 注入慢响应），避免只用 Pro 作为单模型速度基线。
- 关键结果：正常场景所有变体 100%，竞速 mean 5.86s / p95 11.63s，低于单 Flash 的 6.37s / 12.72s；故障注入下单 Pro、单 Flash 均为 0%，路由/竞速/融合均为 100%；尾延迟单 Pro p95 31.73s、单 Flash 16.58s、竞速 11.53s。

## 2. 独立评委

- `.env.local` 设置 `JUDGE_ENGINE=qwen`；正常场景优先由 Qwen 抽检，候选重叠时自动选独立 active engine。
- 抽检前会检查该次运行的候选列表：首选评委在候选中时回退到独立引擎；如果所有 active engine 都在候选中，才跳过抽检。
  - 当前 `hedge` 候选是 Flash + Qwen，因此 Qwen 重叠，改由 Pro 独立抽检（15 份，`judgeFallback=true`）；
  - 既有结构化 `fuse` 候选是 Pro + Flash + Qwen；新增 GLM-4 Flash 后，10 条输出改由独立 GLM 补评（未重跑候选）；
  - 开放文本 `fuse` 以 Qwen 为独立评委，并主动把 Qwen 从候选中剔除（候选为 Flash + Pro，5 份）。
- 本轮共产生 **75 个独立评委样本**：单 Pro 15、单 Flash 15、路由 15、hedge 15、融合 15；评委引擎分布为 Qwen 50、Pro 15、GLM 10。hedge 98.2（15 份，Pro 评委）、融合 95.9（15 份，5 份 Qwen + 10 份 GLM）、单 Pro 97.1（15 份，Qwen 评委）。不同评委引擎的绝对分不可直接横向比较；样本仍少，且融合分数是混合评委的均值，不宜与单 Pro 的 Qwen 分直接比较。
- 因此，报告里实际出现的评委分数不再来自候选模型自评；已有三个评委模型（Qwen 首选 + Pro 回退 + GLM 结构化 fuse 补评），但没有人工盲评。
- 防回退：`.env.example` 已将 Qwen 列为默认必需环境；登录后的 `/api/health` 返回 `judge`（配置/实际评委、fallback、overlap、degraded）；缺少 Qwen 时会显示降级，报告生成脚本也会拒绝生成可能误导的文档。未登录的公开健康检查只返回 status/time/accessGate。
- 可追溯：独立评委结果除进入 `data/experiments.json` 外，还写入 SQLite 的 `judge_scores` 表（评委引擎、模型、分数、维度、policy 版本、来源）；`pnpm evidence:manifest` 生成 `EVIDENCE_MANIFEST.json`，记录代码提交、数据 hash、模型/评委覆盖和证据文件 hash。

## 3. 真实上游故障 mock

`pnpm smoke:real-fault` 启动一个只监听本机的 HTTP 上游，`callEngine` 使用 `injected=false` 发起请求：

| 场景 | 模拟行为 | 结果 | 错误码 | HTTP | injected |
|---|---|---|---|---:|---|
| real-http-429 | 上游直接返回 429 | 失败 | RATE_LIMITED | 429 | false |
| real-http-500 | 上游直接返回 500 | 失败 | UPSTREAM_500 | 500 | false |
| real-timeout | 上游延迟 600ms，客户端超时 150ms | 超时 | TIMEOUT | — | false |
| real-http-401 | 上游直接返回 401 | 失败 | UNAUTHORIZED | 401 | false |

原始记录见 [`data/real-fault-smoke.json`](../data/real-fault-smoke.json)。

> 这是 provider 级真实 HTTP 故障验证，不是完整“多引擎 + 生产上游故障”端到端实验；它的最小价值是证明 429/500/401/超时在 `injected=false` 时能被正确分类，而不是只能靠注入。

## 4. 当前仍存在的证据边界

- 149 条仍是小样本；p95 接近最大值，不足以宣称统计显著性。
- 结构化 `fuse` 的 GLM 评分基于既有候选输出，没有重跑候选；融合 95.9 是 Qwen 5 份 + GLM 10 份的混合均值，不能与单 Pro 的 Qwen 分直接比较；没有人工盲评。
- 真实故障 mock 只覆盖 provider 调用层；没有覆盖真实多供应商同时故障的生产场景。
- GLM 已配置为补评评委；未来若重新运行 fuse，仍需要单独确定候选与评委策略，避免 GLM 同时成为候选。

## 5. 复现

```bash
pnpm eval
pnpm smoke:cross-vendor
pnpm smoke:real-fault
pnpm report
```

完整实验描述与图表见 [`docs/REPORT.md`](REPORT.md)。
