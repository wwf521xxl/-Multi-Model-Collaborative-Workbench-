# 跨供应商冒烟记录（Top 3）

生成时间：2026-12-25 15:20（Asia/Shanghai）  
数据来源：[`data/cross-vendor-smoke.json`](../data/cross-vendor-smoke.json)  
运行入口：`pnpm smoke:cross-vendor`（默认本地 `http://localhost:3000`，也可设置 `BASE_URL`）

## 当前模型池

| 模型 | 供应商 | 状态 |
|---|---|---|
| DeepSeek V4.1 Flash | DeepSeek | 已启用 |
| DeepSeek V4 Pro | DeepSeek | 已启用 |
| 通义千问 Plus | 阿里云 | 已启用 |
| 智谱 GLM-4 Flash | 智谱 AI | 适配器预留，未配置 |

启用 Qwen 后，系统有 3 个在线模型、2 个供应商。竞速并行优先选择不同供应商的候选（当前为 Flash + Qwen），融合评审最多选择 3 个优先覆盖不同供应商的候选（当前为 Pro + Flash + Qwen）。

## 冒烟结果

| 场景 | 用例 | 实际候选 | 结果 | 端到端 | Tokens | 检查项 |
|---|---|---|---|---:|---:|---:|
| 单模型 Qwen | copy | Qwen Plus | 成功 | 5.19s | 445 | 100 |
| 竞速并行 | copy | V4.1 Flash + Qwen Plus | 成功，Qwen 胜出 | 4.93s | 445 | 100 |
| 融合评审 | contract | V4 Pro + V4.1 Flash + Qwen Plus | 成功，三份候选结构化融合 | 11.85s | 4152 | 100 |

运行 ID：

- 单模型 Qwen：`run_my2nusvv_f2bc20a0`
- 竞速并行：`run_my2nuwwe_0f275c07`
- 融合评审：`run_my2nv0pn_9915979d`

可在 `/logs` 中按运行 ID 查看完整 trace；公网入口需要先通过 `/access` 演示口令。

## 证据截图

- [跨供应商竞速 trace](../artifacts/screenshots/cross-vendor-hedge.png)：Flash 与 Qwen 并发，Qwen 胜出，Flash 按预期取消。
- [跨供应商融合 trace](../artifacts/screenshots/cross-vendor-fuse.png)：Pro、Flash、Qwen 三候选并发，结构化融合胜出。


## 观察与边界

- Qwen 适配器使用 DashScope 的 OpenAI 兼容端点（`qwen-plus`），真实调用成功；单模型、竞速、融合三种路径都实际走到了 Qwen。
- 竞速中 Flash 的状态是 `cancelled`，这是 Qwen 先通过校验后主动取消的**预期行为**，不是调用失败；该样本不能用来判断 Qwen 与 Flash 的质量高低。
- 融合评审的 `contract` 是结构化任务，走 JSON 字段合并，没有调用文本评审模型；Top 4 已把 `JUDGE_ENGINE` 改为 `qwen`，开放文本融合会从候选中剔除 Qwen，避免评委重叠（结构化任务无评委）。
- 本冒烟只验证跨供应商连通与候选策略；Top 4 已另外把全量实验扩展到 5/3/3/2 并启用 Qwen 独立评委，详见 `docs/REPORT.md` 与 `docs/TOP4_EVIDENCE.md`。
- Qwen Key 曾在对话中出现，当前仅用于本机 `.env.local`；建议在验收后与 DeepSeek Key 一起轮换。
