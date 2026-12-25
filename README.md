# NEXUS · 多模型协同调度台

> 0324 线上实操作业：可在线访问的多模型协同执行工作台。  
> 自动路由、竞速并行、融合评审、异常自动切换、内容合规过滤，一条 trace 全部可复盘。

![Next.js](https://img.shields.io/badge/Next.js-16.5-000?logo=nextdotjs&logoColor=white)
![TypeScript](https://img.shields.io/badge/TypeScript-5.9-3178C6?logo=typescript&logoColor=white)
![Node](https://img.shields.io/badge/Node.js-24-339933?logo=nodedotjs&logoColor=white)
![pnpm](https://img.shields.io/badge/pnpm-11.28-F69220?logo=pnpm&logoColor=white)
![License](https://img.shields.io/badge/license-MIT-lightgrey)

**在线预览**：当前临时隧道 <https://tadm9z-ip-111-79-187-31.tunnelmole.net>（已启用演示口令，口令由项目维护者提供；免费预览链接，随本机隧道进程存活；长期验收请使用 [部署说明](#部署) 部署到 VPS / 容器平台）。  
**对比报告**：[`docs/REPORT.md`](docs/REPORT.md) · 应用内 `/report`  
**演示动线**：[`docs/DEMO_SCRIPT.md`](docs/DEMO_SCRIPT.md)  
**架构说明**：[`docs/ARCHITECTURE.md`](docs/ARCHITECTURE.md) · **部署说明**：[`docs/DEPLOYMENT.md`](docs/DEPLOYMENT.md)

---

## 1. 这是什么

一个面向业务任务的多模型调度控制台，不是“几个模型并排聊天”的套壳：

- **3 类能力**：自动路由、竞速并行、融合评审；单模型基线用于对照实验。
- **3 个模型在线**：DeepSeek V4.1 Flash + DeepSeek V4 Pro + Qwen Plus；GLM 适配器已内置，配置 Key 后自动启用。
- **3 道合规关卡**：输入过滤、系统提示约束、输出复检；覆盖广告法极限词、高危词、PII 与提示词注入。
- **4 级容错**：超时、重试、熔断、降级；注入故障与真实故障走同一套状态机。
- **1 条 trace**：输入 → 路由/竞速/融合 → 模型调用 → 输出复检 → 结果判定，每一步都有时间、耗时、token 与原因。
- **可复现实验**：3 组业务用例 × 5 个变体 × 正常/故障/尾延迟/合规场景，原始记录与聚合结果都在 `data/experiments.json`。

原始 83 次对比实验在仅配置 DeepSeek 两个模型时采集；当前演示环境已额外启用 Qwen Plus，竞速/融合会优先覆盖不同供应商，跨供应商冒烟结果见 [`docs/CROSS_VENDOR_SMOKE.md`](docs/CROSS_VENDOR_SMOKE.md)。GLM 适配器仍保留在 `src/lib/engine-defs.ts`，加 `ZHIPU_API_KEY` 即可扩展。

---

## 2. 页面

| 路由 | 作用 |
|---|---|
| `/` | 工作台：用例、模式、故障注入、实时 SSE 时间线、结果/各模型原答/合规报告/原始 JSON |
| `/cases` | 3 组业务用例、合规演练、自定义任务 |
| `/compare` | 交互式对比实验：正常 / 故障 / 尾延迟，完成率、p95、Tokens、检查项得分 |
| `/logs` | 调度与容灾日志：筛选、查看完整 trace、导出列表 JSON |
| `/report` | 完整对比报告：摘要、图表、证据日志、方法、局限、复现步骤 |
| `/admin` | 模型接入、熔断器、合规词表、运行参数、实验数据状态 |

**评审快速演示**（工作台右上方）：

1. **自动路由**：电商文案 → Flash 首跳，展示路由与校验。
2. **故障切换**：合同审阅 + Pro 1.5s 超时注入 → 自动降级到 Flash。
3. **融合评审**：双模型候选 + 评审模型融合。
4. **敏感词演示**：输入含“国家级 / 100%有效 / 根治 / 零风险” → 输入改写 → 输出复检。
5. **单模型基线**：合同审阅 + Pro，无降级，用于对照。

### 主题与设计系统

- **默认浅色**：`src/app/globals.css` 的 `:root` 定义浅色值，`.dark` 覆盖为深色值；给 `<html>` 加 `className="dark"` 即可切回深色，无需改组件。
- **语义 token**：`background` / `foreground` / `card` / `surface` / `surface-muted` / `border` / `info` / `success` / `warning` / `danger` / `violet` / `code` 等通过 `@theme inline` 映射为 Tailwind 类（如 `bg-card`、`text-muted-foreground`、`bg-success-soft`、`border-danger-border`）。
- **图表配色**：`src/lib/format.ts` 的 `VARIANT_COLORS` 指向 `var(--chart-*)`；`experiment-charts.tsx` 的坐标轴、网格、Tooltip 全部读取主题变量，不写死深色值。
- **状态对比度**：成功/警告/危险/信息/合规改写等状态使用「深色文字 + 浅色底 + 同色系边框」组合；模型在线/未配置、熔断/降级、合规命中/拦截在浅色底上仍可辨。
- **截图**：`artifacts/screenshots/` 已按浅色主题重截，包括 `/`、`/compare`、`/cases`、`/logs`、`/report`、`/admin` 与故障/合规验收现场。

---

## 3. 架构

```text
浏览器（Next.js App Router + React 19 + Tailwind 4）
        │ SSE / REST
Next.js Route Handlers（Node Runtime）
  ├─ 输入层：zod 校验 → 输入合规（DFA/PII/注入）→ 任务画像
  ├─ 调度层：单模型对照 / 自动路由 / 竞速并行 / 融合评审
  ├─ 执行层：Adapter（DeepSeek / Qwen / GLM）+ 超时/重试/熔断/降级
  ├─ 输出层：Schema 校验 → 输出合规 → 安全改写/换模型/拦截
  ├─ 观测层：trace_id + 事件日志 + 指标 + 评测
  └─ 数据层：SQLite（node:sqlite）+ data/experiments.json
        │
        └─ 外部：DeepSeek / DashScope / 智谱（OpenAI 兼容）
```

调度策略：

| 模式 | 行为 | 目标 |
|---|---|---|
| `single` | 直接调用一个模型，不重试、不降级 | 单模型基线 |
| `route` | 规则选主引擎；失败重试 → 降级 → 结构化修复 | 默认模式，平衡成本/延迟/可用性 |
| `hedge` | 两个模型并发（优先不同供应商）；首个通过合规与校验的结果胜出，其余取消 | 尾延迟与弱网 |
| `fuse` | 最多三个模型并发（优先不同供应商）；结构化任务做字段融合，文本任务由评审模型融合 | 高风险任务、交叉验证 |

容错细节：单引擎 60s 超时，429/5xx/网络错误重试 1 次，401/403 立即切换；连续 3 次真实失败熔断 30s；结构化任务在输出不合法时用同一引擎修复一次再降级；全部失败时保留已成功候选并给出明确错误。

合规细节：输入侧自动改写广告法极限词、脱敏 PII、拦截提示词注入与高危词；输出侧再做一次同样的检查；高风险内容不会暴露原始输出，日志中记录命中、动作与改写结果。

---

## 4. 快速开始

环境：Node.js 24（`node:sqlite` 内置；Node 22.5+ 也可），pnpm 11.28+。

```bash
cp .env.example .env.local
# 编辑 .env.local，填写 DEEPSEEK_API_KEY
pnpm install
pnpm dev
# http://localhost:3000
```

> 如果设置了 `DEMO_ACCESS_CODE`，浏览器会先跳到 `/access`；输入口令后写入 12 小时有效的 HttpOnly Cookie。留空该变量可关闭门禁。演示口令不要写进 README 或提交到 Git。

生产模式：

```bash
pnpm build
pnpm start
# 或使用 standalone 输出
pnpm start:standalone
```

测试与实验：

```bash
pnpm lint          # ESLint
pnpm typecheck     # tsc --noEmit
pnpm test          # Vitest：合规、校验器、调度器
pnpm eval          # 真实调用模型，生成 data/experiments.json 与 SQLite 运行记录
pnpm screenshots   # 用本机 Edge 截取全页截图（需要 playwright-core）
pnpm evidence      # 重新截取故障切换/合规/日志证据截图
pnpm public-check  # 登录后通过 BASE_URL 做一次公网实测并截图
pnpm smoke:cross-vendor  # Qwen 单模型 / Flash+Qwen 竞速 / Pro+Flash+Qwen 融合冒烟
pnpm tunnel        # 临时公网预览（tunnelmole，随机子域名，依赖本机进程）
```

> 首次运行 `pnpm eval` 会真实消耗 token；当前实验规模为正常 3 次/变体/用例、故障 2 次、尾延迟 2 次、合规 2 次，共约 83 次运行，视网络情况约 20—40 分钟。可通过 `EVAL_SCENARIOS=compliance` 只跑某个场景做快速验证。

### 环境变量

| 变量 | 默认 | 说明 |
|---|---|---|
| `DEEPSEEK_API_KEY` | — | 必填（默认演示环境） |
| `DEEPSEEK_BASE_URL` | `https://api.deepseek.com` | OpenAI 兼容地址 |
| `DEEPSEEK_FLASH_MODEL` / `DEEPSEEK_PRO_MODEL` | `deepseek-flash` / `deepseek-v4-pro` | 模型名可覆盖 |
| `QWEN_API_KEY` / `ZHIPU_API_KEY` | — | 第二供应商；当前演示已启用 Qwen Plus，ZHIPU 可选 |
| `JUDGE_ENGINE` | `pro` | 融合评委引擎；当前与候选存在重叠，报告中已声明 |
| `REASONING_EFFORT` | `low` | 演示环境降低推理 token 与延迟 |
| `MAX_INPUT_CHARS` | `12000` | 单次输入上限 |
| `DATABASE_PATH` | `./data/workbench.sqlite` | SQLite 路径 |
| `CIRCUIT_FAILURE_THRESHOLD` / `CIRCUIT_OPEN_MS` | `3` / `30000` | 熔断参数 |
| `RUN_RATE_LIMIT` / `RUN_RATE_WINDOW_MS` | `30` / `60000` | 单 IP 请求限流 |
| `DEMO_ACCESS_CODE` | — | 设置后启用 `/access` 演示口令门禁；留空关闭 |
| `DAILY_RUN_LIMIT` / `DAILY_TOKEN_LIMIT` | `200` / `600000` | 最近 24h 全局运行次数 / Token 预算上限，`0` 为不限 |
| `*_INPUT_PRICE_PER_M` / `*_OUTPUT_PRICE_PER_M` | — | 可选：配置后显示估算成本 |

---

## 5. 实验与报告

- **3 组业务用例**：电商上新文案（广告法合规）、合同条款抽取与风险审阅（结构化 JSON）、客服工单分流与安全回复（分类/优先级/政策约束）。
- **5 个变体**：单模型 Pro、单模型 Flash、自动路由、竞速并行、融合评审。
- **场景**：正常、故障注入（主引擎 1.5s 超时）、尾延迟（Pro 2.5s 慢响应）、合规演练（输入极限词）。
- **客观指标**：完成率由规则判定；检查项得分是规则通过比例；延迟为端到端；token 为成本代理。
- **评委抽检**：每个用例/变体抽 1 份正常样本评分；评委模型为 Pro，与候选存在重叠，报告已声明局限。
- **基础设施重试**：正常/尾延迟样本遇网络错误会重跑该样本（不计作模型降级），故障注入样本不重跑。
- **跨供应商冒烟**：当前部署额外启用 Qwen Plus；`pnpm smoke:cross-vendor` 会验证单模型 Qwen、Flash+Qwen 竞速、Pro+Flash+Qwen 融合，记录见 [`docs/CROSS_VENDOR_SMOKE.md`](docs/CROSS_VENDOR_SMOKE.md)。

完整结果、失败样本、证据日志与局限见 [`docs/REPORT.md`](docs/REPORT.md)。  
`/report` 页面读取 `data/experiments.json`，可打印/保存 PDF；`/api/experiments` 可直接下载原始数据。跨供应商冒烟是单独的 `data/cross-vendor-smoke.json`，不混入原始 83 次实验数据集。

---

## 6. API

| 方法 | 路径 | 说明 |
|---|---|---|
| `POST` | `/api/run` | 运行一次调度，返回 SSE 事件流（`step` / `result` / `done`） |
| `GET` | `/api/runs` | 运行列表；支持 `limit`、`caseId`、`mode`、`status`、`scenario` |
| `GET` | `/api/runs/:id` | 单次运行详情（含 trace、合规报告、评测） |
| `GET` | `/api/stats` | 运行统计、熔断器、引擎状态 |
| `GET` | `/api/health` | 健康检查 |
| `GET` | `/api/experiments` | 实验数据 JSON |
| `POST` | `/api/feedback` | 结果反馈（up/down） |
| `POST` | `/api/admin/reset` | 重置全部或单个熔断器 |

`POST /api/run` 示例（本地未设置 `DEMO_ACCESS_CODE` 时可直接调用；启用门禁后需先访问 `/access` 获取授权 Cookie）：

```bash
curl -N -X POST http://localhost:3000/api/run \
  -H 'Content-Type: application/json' \
  -d '{"caseId":"contract","mode":"route","faultType":"timeout"}'
```

请求体字段：`caseId`（`copy` / `contract` / `ticket` / `compliance` / `custom`）、`input`、`mode`（`single` / `route` / `hedge` / `fuse`）、`engineId`、`faultType`（`none` / `timeout` / `rate_limit` / `server_error` / `invalid_key` / `slow`）、`faultEngineId`、`scenario`。

---

## 7. 目录结构

```text
src/
  app/                     Next.js 页面与 API Route Handlers
    api/                   run / runs / stats / health / experiments / feedback / admin
    cases/ compare/ logs/ report/ admin/
  components/              Workbench、时间线、结果面板、合规面板、图表、管理台
  lib/
    orchestrator.ts        调度状态机（路由/竞速/融合/降级/修复）
    providers.ts           OpenAI 兼容适配器、超时、注入故障、重试判断
    compliance.ts          广告法/PII/注入/高危词规则
    validators.ts          三组业务用例的验收规则
    engines.ts             DeepSeek / Qwen / GLM 适配器与路由计划
    circuit.ts             熔断器
    db.ts                  SQLite（node:sqlite）运行记录
    experiments.ts         实验数据读写
    cases.ts               三组业务用例与合规演练用例
    judge.ts               评委抽检
  scripts/eval.ts          对比实验 CLI
  scripts/                 screenshots 等开发脚本
data/
  experiments.json         原始双模型实验结果（提交物）
  cross-vendor-smoke.json  跨供应商冒烟记录（Qwen / Flash+Qwen / Pro+Flash+Qwen）
  workbench.sqlite         运行日志（演示种子；已包含本次实验记录，可清空重跑）
docs/                     架构、部署、报告、演示动线
artifacts/screenshots/     验收截图
Dockerfile / docker-compose.yml / Caddyfile
```

---

## 8. 部署

推荐：**香港/新加坡轻量云服务器 + Docker Compose + Caddy**，避免大陆服务器 + 域名的 ICP 备案周期；或 **Zeabur / Railway**（挂载持久化卷）。

```bash
# 服务器上
cp .env.example .env
# 编辑 .env，填入 DEEPSEEK_API_KEY 与 DOMAIN
docker compose up -d --build
```

- `app` 容器运行 Next standalone server；`data/` 挂载卷保存 SQLite 与实验数据。
- `caddy` 自动申请 HTTPS 证书并反代到 `app:3000`。
- 也可以直接运行 `pnpm build && pnpm start`，放在 Nginx/Caddy 后面。
- 不推荐 Vercel：SQLite 不持久，Serverless 函数时长对“并行等待 + 评审”不友好，国内访问也不稳定。

更多细节、环境变量清单、HTTPS、备份和安全建议见 [`docs/DEPLOYMENT.md`](docs/DEPLOYMENT.md)。

---

## 9. 工程与安全

- `pnpm lint` / `pnpm typecheck` / `pnpm test` / `pnpm build` 全部通过；GitHub Actions 配置在 `.github/workflows/ci.yml`。
- 单元测试覆盖：合规改写/脱敏/注入、三组用例校验器、路由降级、竞速取消、融合评审、注入输入拦截。
- API 入参使用 zod；输入长度限制；单 IP 限流（默认 30 次/分钟）；模型 Key 只存在服务端环境变量，不写入日志。
- 已实现 `/access` 演示口令门禁（设置 `DEMO_ACCESS_CODE` 后生效，覆盖页面与 `/api/*`，`/api/health` 与 `/api/access` 除外）和最近 24h 全局运行次数/Token 预算；预算状态见 `/api/health` 的 `budget` 字段。
- 高风险输出在落库前替换为占位符；公开日志中 PII 已脱敏。
- **Key 轮换流程**：在 DeepSeek / 千问 / 智谱控制台生成新 Key → 更新 `.env.local`（不要提交）→ 重启服务 → 撤销旧 Key；密钥只放服务端环境变量。当前演示环境已启用统一口令门禁，生产仍建议管理员独立登录、审计与 IP allowlist。

**已知局限**（详见报告）：

1. 原始 83 次对比实验只配置了 DeepSeek 两个模型；当前已启用 Qwen Plus 并补了跨供应商冒烟，但全量实验尚未在跨供应商配置下重跑。正常场景下单模型 Flash 延迟最低；多引擎的收益主要发生在主引擎（Pro）故障/变慢与高风险任务交叉验证时，不是无条件比单 Flash 更快。
2. 故障为请求级注入，用于稳定验收；不是真实上游故障；真实网络错误日志同样被记录。
3. 样本量小（3/2/2/2），结论以工程可用性为主，不宣称统计显著性。
4. 评委模型与部分候选重叠；正常场景质量结论需结合规则指标判断。
5. 当前未配置计价，Token 是成本代理；生产需接入预算与计费。
6. 合规词表为演示级，生产建议接入云内容安全 API 并加人工复核。

---

## 10. 验收自检

| 验收维度 | 对应实现 | 证据 |
|---|---|---|
| 结果满意度 | 3 组业务用例、规则验收、可用输出 | `/cases`、`/report`、`data/experiments.json` |
| 应用流畅度 | SSE 实时时间线、竞速取消、进度状态 | `/`、截图、`/logs` |
| 使用稳定性 | 超时/重试/熔断/降级/修复/限流 | 故障注入、单元测试、`/logs` |
| 界面美观度 | 浅色语义主题、控制台信息层级、响应式 | `artifacts/screenshots/` |
| 工程规范性 | README、架构/部署文档、CI、测试、Docker | 本仓库 |

---

## License

MIT。演示数据与业务样例均为虚构/脱敏；真实业务接入前请替换为你的数据并完成隐私与合规评审。
