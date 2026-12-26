# 架构说明

## 1. 设计目标

这个工作台要同时回答三个问题：

1. **同一任务，不同模型怎么协同？** → 自动路由、竞速并行、融合评审。
2. **模型挂了一个怎么办？** → 超时、重试、熔断、降级、结构化修复。
3. **怎么证明协同有效、且过程可信？** → 固定验收规则、真实运行、完整 trace、可复现实验。

因此，系统的核心不是“多调几次模型”，而是一个**可观测的调度状态机**。

## 2. 请求链路

```text
POST /api/run
  → zod 校验 / 限流 / 输入长度 / 用例解析
  → 原子预算预留（runs + active reservations + token estimate）
  → 输入合规 analyzeCompliance(input, 'input')
      ├─ 提示词注入 → 拦截
      ├─ PII → 脱敏
      ├─ 广告法极限词 → 改写
      └─ 高危词 → 拦截（安全语境降级为提示）
  → runOrchestration()
      ├─ single：直接调用 one engine
      ├─ route：getRoutePlan() → 主引擎 + 降级链
      ├─ hedge：getHedgeEngines() → 并发 + 首胜 + 取消
      └─ fuse：getFuseEngines() → 并发 + 结构化融合/评审融合
  → 输出合规 analyzeCompliance(output, 'output')
  → validateCaseOutput()
  → saveRun() → SQLite
  → 释放预算预留
  → SSE 返回 result + done（客户端断开时 AbortController 中止在途请求）
```

### 2.1 输入合规

输入合规发生在模型调用之前，只有三个出口：

- `pass`：原样发送，日志记录通过。
- `rewritten` / `masked`：广告法极限词替换、PII 脱敏后发送；原命中词与替换结果写入 `compliance.input.hits`。
- `blocked`：提示词注入或高危词命中，**不调用任何模型**，直接返回安全拒绝。

这样做的目的：避免把已经命中的高危文本再发给上游，也避免把 PII 泄露给模型供应商。

### 2.2 调度模式

- **单模型**：`getSingleEngine()` 选指定引擎或 Pro；不重试、不降级、不修复。它是公平对照基线。
- **自动路由**：`getRoutePlan()` 根据 `requiresJson`、任务类型、风险等级选主引擎；失败后按链降级（已配置 Qwen/GLM 时进入降级链）。
  - 创意/轻任务：Flash 首跳，Pro/Qwen 兜底。
  - 结构化/服务/高风险：Pro 首跳，Flash/Qwen 兜底。
- **竞速并行**：两个引擎同时发请求；优先选不同供应商的两个引擎（有 Qwen 时为 Flash+Qwen；只有 DeepSeek 时回退 Flash+Pro）；每个候选先做输出合规 + 验收校验；第一个完全通过的候选胜出，并 `AbortController.abort()` 另一个。
- **融合评审**：
  - 候选选择优先覆盖不同供应商，最多 3 个；当前四模型部署为 Flash + Pro + Qwen + GLM（GLM 同时用于既有结构化 fuse 的独立补评）。
  - 结构化任务：对多个通过校验的 JSON 做字段级合并（数组并集、标量以 Pro 为主，记录分歧字段），再复核。
  - 开放文本任务：把通过校验的候选交给评审模型，由评审模型融合成最终答案；评审模型失败则回退到得分最高的候选。

### 2.3 输出合规与验收

输出合规与输入合规共用同一套规则，但输出侧多了验收校验：

- 合规被拦截 → 候选无效，触发降级/回退；原始输出不进入 `engineAnswers`（替换为占位符）。
- 广告法极限词 → 自动改写；PII → 脱敏；之后重新检查。
- 结构化任务 → `parseJsonObject()` + zod schema；失败则尝试一次修复调用，再失败则降级。
- 验收规则 → `validateCaseOutput()`，由固定的业务规则判断完成率，避免主观“看起来不错”。

### 2.4 容错状态机

每个引擎调用经过 `runStep()`：

- 调用前检查熔断器；打开则跳过并记录。
- 单次调用 60s 超时（`AbortController`）；外部取消（竞速胜出/用户停止）立即生效。
- 429 / 5xx / 网络错误最多重试 1 次（仅 route 模式）；401/403 不重试直接切换。
- 真实失败计入熔断：连续 3 次失败打开 30s，冷却后半开探测；注入故障**不计入**熔断。
- 全部失败：保留已成功的候选；没有候选时返回明确错误与完整 trace。
- 结构化修复：最多 1 次，使用同一引擎，带失败项提示。

### 2.5 日志模型

每次运行一条 `trace`，步骤类型：

```text
input → compliance_input → route|hedge|fuse → model_call*
      → compliance_output → schema_check → repair|judge|fallback → result
```

每个步骤包含：`id`、`seq`、`timestamp`、`type`、`title`、`status`、`engineId`、`engineName`、`detail`、`latencyMs`、`data`。

SSE 的 `step` 事件会在步骤开始时先发 `running`，完成后用同一 `id` 更新；前端按 `id` 替换，所以页面能看到“正在调用 → 完成/失败/取消”的实时变化。最终 `result` 事件会带上完整 trace，前端用它做最终对齐。

## 3. 数据模型

`src/lib/db.ts` 使用 Node 24 内置 `node:sqlite`，一个文件即可运行；`runs` 表的主键是 `runId`，同时保存结果 JSON 与用于查询的冗余列（状态、耗时、token、通过/得分、胜出引擎）。

```sql
runs(
  id, created_at, case_id, case_name, mode, scenario, engine_id, fault,
  status, input, raw_input_length, final_text, result, trace, metrics,
  compliance, engine_answers, evaluation, error, duration_ms, tokens,
  passed, score, winner
)
feedback(id, run_id, created_at, rating, comment)
judge_scores(run_id, judge_engine_id, judge_model, score, rationale,
             dimensions, policy_version, source, created_at)
budget_reservations(id, created_at, expires_at, estimated_tokens)
```

`judge_scores` 保存独立评委评分与元数据（JSON 聚合之外的可追溯记录，主键包含来源与 policy 版本）；`budget_reservations` 只用于并发准入，运行结束后释放，过期记录按 TTL 清理。`runs` 另存 `fallback` 与 `compliance_hits` 派生列，`getStats` 用单条 SQL 聚合，不再逐行解析 trace/compliance JSON。

`data/experiments.json` 是另一个独立产物：可提交、可对比、可下载；它不依赖 SQLite。`/report` 和 `/compare` 读取它。`artifacts/EVIDENCE_MANIFEST.json` 记录代码提交（`codeCommit`）、数据 hash、模型/评委配置与各证据文件 hash。

## 4. 前端与交互

- Next.js 16 App Router + React 19 + Tailwind 4；默认浅色“任务控制台”视觉，语义色 token 支持通过 `.dark` 切换深色。next-themes 提供导航栏「浅色 / 深色 / 跟随系统」三态切换与 localStorage 持久化；Toaster 与 meta theme-color 随 `resolvedTheme` 更新。
- 无障碍：skip link、focus-visible、aria-current/aria-live/aria-pressed、可键盘访问的日志滚动区域、reduced-motion；`scripts/a11y-audit.mjs` 使用 axe-core 对 7 个路由 × 2 主题做自动审计。
- 工作台左侧配置、右侧“评审快速演示 + 实时时间线 + 结果”。结果面板有 5 个 tab：最终结果、调度时间线、各模型原答、合规报告、原始 JSON。
- `/logs` 使用服务端筛选、搜索与分页（默认 100 条/页），展示总数并可访问全部历史；保留/归档由 `scripts/archive-runs.ts` 手动执行，默认 dry-run。
- SSE 客户端用 `fetch` + `ReadableStream`，没有额外 WebSocket 依赖；`/api/run` 在 stream `cancel()` 或 request abort 时用 `AbortController` 中止在途模型调用。
- 失败/取消/限流都有明确的 UI 状态；结果面板支持复制、下载 JSON、查看日志、点赞/点踩反馈。
- 所有页面不依赖 Google Fonts 或境外 CDN；静态资源在本地。

## 5. 实验设计

- 本轮实验已启用 DeepSeek V4.1 Flash / V4 Pro + Qwen Plus；跨供应商冒烟见 `docs/CROSS_VENDOR_SMOKE.md`，真实故障 mock 见 `docs/TOP4_EVIDENCE.md`。
- 正常：3 用例 × 5 变体 × 5 次。
- 故障：3 用例 × 5 变体 × 3 次（单模型 Pro、单模型 Flash、路由、竞速、融合；故障为 1.5s 超时注入）。
- 尾延迟：3 用例 × 3 变体 × 3 次（单模型 Pro、单 Flash、竞速；注入 2.5s 慢响应）。
- 合规：合规演练用例 × 2 次。
- 评委抽检：正常场景优先使用配置的评委（当前 Qwen）；若首选评委出现在候选中，自动回退到独立 active engine（当前 hedge 使用 Pro），仍重叠时跳过。登录后的 `/api/health` 暴露配置/实际评委及 fallback/overlap 状态；未登录只返回最小健康状态。
- 基础设施重试：正常/尾延迟/合规样本遇网络错误会重跑，避免网络抖动误判为模型能力差异；故障场景不重跑。
- 完成率由规则判定；p95 为 nearest-rank（小样本时接近最大值），报告中明确样本量。

## 6. 安全边界

- API Key 只在服务端环境变量中，不写入日志、不返回给客户端；`.env.local` 不提交。
- 输入长度上限、单 IP 限流、zod 校验；SSE 有 heartbeat。预算采用 SQLite `BEGIN IMMEDIATE` 预留，避免并发请求同时通过准入；客户端断开时取消上游请求。
- 设置 `DEMO_ACCESS_CODE` 后启用 `/access` 演示口令门禁（页面与 `/api/*`，`/api/health` 除外）；生产环境未设置该变量时 fail-closed。`/api/run` 另有最近 24h 运行次数/Token 预算；HTTPS 请求下访问 Cookie 带 `Secure`，并统一设置基础安全响应头。
- 高风险输出不落库原文；PII 在输入/输出两侧脱敏。
- 演示口令覆盖管理页但不等于生产级管理员鉴权；生产仍建议独立管理员登录、IP allowlist 与审计，并轮换所有已暴露的模型 Key。
- 演示词表不是生产级内容安全系统；生产建议接入云内容安全 API 与人工复核。
