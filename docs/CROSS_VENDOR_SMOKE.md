# 跨供应商冒烟记录（Top 3）

生成时间：2026/12/26 11:30（Asia/Shanghai）  
数据来源：[`data/cross-vendor-smoke.json`](../data/cross-vendor-smoke.json)  
运行入口：`pnpm smoke:cross-vendor`（默认本地 `http://localhost:3000`，也可设置 `BASE_URL`）

## 当前模型池

| 模型 | 供应商 | 状态 |
|---|---|---|
| DeepSeek V4.1 Flash | DeepSeek | 已启用 |
| DeepSeek V4 Pro | DeepSeek | 已启用 |
| 通义千问 Plus | 阿里云 | 已启用 |
| 智谱 GLM-4 Flash | 智谱 AI | 已启用 |

当前有 4 个在线模型、3 个供应商。竞速并行优先选择不同供应商的候选；融合评审最多选择 3 个优先覆盖不同供应商的候选。

## 冒烟结果

| 场景 | 用例 | 实际候选 | 结果 | 端到端 | Tokens | 检查项 |
|---|---|---|---|---|---|---:|---:|---:|
| 单模型 Qwen | copy | 通义千问 Plus | 成功，通义千问 Plus 胜出 | 5.05s | 445 | 100 |
| 竞速并行 | copy | 通义千问 Plus + DeepSeek V4.1 Flash | 成功，通义千问 Plus 胜出 | 4.92s | 445 | 100 |
| 融合评审 | contract | 通义千问 Plus + 智谱 GLM-4 Flash + DeepSeek V4 Pro | 成功，结构化融合 | 19.39s | 4269 | 100 |

运行 ID：

- 单模型 Qwen：`run_my3v2rqc_7fadba23`
- 竞速并行：`run_my3v2vn9_45a71473`
- 融合评审：`run_my3v2zgf_46a1c253`

可在 `/logs` 中按运行 ID 查看完整 trace；公网入口需要先通过 `/access` 演示口令。

## 证据截图

- [跨供应商竞速 trace](../artifacts/screenshots/cross-vendor-hedge.png)：通义千问 Plus + DeepSeek V4.1 Flash 并发，按首个通过校验的结果胜出；截图是日志回放样本。
- [跨供应商融合 trace](../artifacts/screenshots/cross-vendor-fuse.png)：通义千问 Plus + 智谱 GLM-4 Flash + DeepSeek V4 Pro 候选并发，结构化融合胜出。

## 观察与边界

- Qwen 适配器使用 DashScope 的 OpenAI 兼容端点（`qwen-plus`），真实调用成功；单模型、竞速、融合三种路径都实际走到了 Qwen。
- 竞速中 Flash 的状态是 `cancelled`，这是 Qwen 先通过校验后主动取消的**预期行为**，不是调用失败；该样本不能用来判断 Qwen 与 Flash 的质量高低。
- 融合评审的 `contract` 是结构化任务，走 JSON 字段合并，没有调用文本评审模型。
- 本冒烟只验证跨供应商连通与候选策略；Top 4 的全量实验、Qwen/Pro/GLM 独立评委覆盖与真实故障 mock 见 `docs/REPORT.md` 与 `docs/TOP4_EVIDENCE.md`。
- Qwen、DeepSeek、Zhipu Key 曾在对话或本机环境出现，当前仅用于本机 `.env.local`；建议在验收后全部轮换。
