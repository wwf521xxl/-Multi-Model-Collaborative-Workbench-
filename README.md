# NEXUS · 多模型协同调度台

> 0324 线上实操作业：可在线访问的多模型协同执行工作台。  
> 自动路由、竞速并行、融合评审、异常自动切换、内容合规过滤，一条 trace 全部可复盘。

![Next.js](https://img.shields.io/badge/Next.js-16.5-000?logo=nextdotjs&logoColor=white)
![TypeScript](https://img.shields.io/badge/TypeScript-5.9-3178C6?logo=typescript&logoColor=white)
![Node](https://img.shields.io/badge/Node.js-24-339933?logo=nodedotjs&logoColor=white)
![pnpm](https://img.shields.io/badge/pnpm-11.28-F69220?logo=pnpm&logoColor=white)
![License](https://img.shields.io/badge/license-MIT-lightgrey)

**在线预览**：<https://wwfxxl.bond>（已部署到阿里云 ECS + Docker Compose + Caddy，自动 HTTPS；已启用演示口令，口令由项目维护者提供）。  
**提交清单**：[`docs/SUBMISSION.md`](docs/SUBMISSION.md)  
**对比报告**：[`docs/REPORT.md`](docs/REPORT.md) · 应用内 `/report`  
**Top 4 证据**：[`docs/TOP4_EVIDENCE.md`](docs/TOP4_EVIDENCE.md)  
**Top 5 主题与无障碍**：[`docs/TOP5_THEME_A11Y.md`](docs/TOP5_THEME_A11Y.md)  
**前端性能预算**：[`docs/PERFORMANCE.md`](docs/PERFORMANCE.md)  
**演示动线**：[`docs/DEMO_SCRIPT.md`](docs/DEMO_SCRIPT.md)  
**架构说明**：[`docs/ARCHITECTURE.md`](docs/ARCHITECTURE.md) · **部署说明**：[`docs/DEPLOYMENT.md`](docs/DEPLOYMENT.md)

---

## 1. 这是什么

一个面向业务任务的多模型调度控制台，不是“几个模型并排聊天”的套壳：

- **3 类能力**：自动路由、竞速并行、融合评审；单模型基线用于对照实验。
- **4 个模型在线**：DeepSeek V4.1 Flash + DeepSeek V4 Pro + Qwen Plus + GLM-4 Flash；GLM 作为结构化 fuse 的独立评委，不参与既有运行候选。
- **3 道合规关卡**：输入过滤、系统提示约束、输出复检；覆盖广告法极限词、高危词、PII 与提示词注入。
- **4 级容错**：超时、重试、熔断、降级；注入故障与真实故障走同一套状态机。
- **1 条 trace**：输入 → 路由/竞速/融合 → 模型调用 → 输出复检 → 结果判定，每一步都有时间、耗时、token 与原因。
- **可复现实验**：3 组业务用例 × 5 个变体 × 正常/故障/尾延迟/合规场景，原始记录与聚合结果都在 `data/experiments.json`。

本轮对比实验已启用 DeepSeek 双模型 + Qwen Plus，并将样本扩展到正常 5 / 故障 3 / 尾延迟 3 / 合规 2；竞速/融合优先覆盖不同供应商，独立评委与真实故障 mock 结果见 [`docs/TOP4_EVIDENCE.md`](docs/TOP4_EVIDENCE.md)，跨供应商冒烟见 [`docs/CROSS_VENDOR_SMOKE.md`](docs/CROSS_VENDOR_SMOKE.md)。GLM-4 Flash 已配置为结构化 fuse 的独立评委；`ZHIPU_API_KEY` 未配置时会退化为较弱覆盖（结构化 fuse 无法补评）。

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

- **默认浅色，可切换**：`src/app/globals.css` 的 `:root` 定义浅色值，`.dark` 覆盖为深色值；导航栏主题按钮在「浅色 → 深色 → 跟随系统」间循环，使用 `next-themes`，localStorage key 为 `nexus-theme`。Toaster 与 `meta[name="theme-color"]` 随 `resolvedTheme` 动态更新。
- **语义 token**：`background` / `foreground` / `card` / `surface` / `surface-muted` / `border` / `info` / `success` / `warning` / `danger` / `violet` / `code` 等通过 `@theme inline` 映射为 Tailwind 类（如 `bg-card`、`text-muted-foreground`、`bg-success-soft`、`border-danger-border`）。
- **图表配色**：`src/lib/format.ts` 的 `VARIANT_COLORS` 指向 `var(--chart-*)`；`experiment-charts.tsx` 的坐标轴、网格、Tooltip 全部读取主题变量，不写死深色值。
- **状态对比度**：成功/警告/危险/信息/合规改写等状态使用「深色文字 + 浅色底 + 同色系边框」组合；模型在线/未配置、熔断/降级、合规命中/拦截在浅色底上仍可辨。
- **截图**：`artifacts/screenshots/` 已按浅色主题重截，包括 `/`、`/compare`、`/cases`、`/logs`、`/report`、`/admin` 与故障/合规验收现场；另附深色主题 `home-dark.png`。
- **无障碍审计**：`pnpm a11y` 使用 axe-core 4.14.1 对 7 个路由 × 浅色/深色两套主题做 WCAG 2 A/AA 自动审计，当前 14/14 次 0 violations；另有 skip link、焦点样式、`aria-current`/`aria-live`/`aria-pressed`、可键盘访问的日志滚动区域、Recharts 图表可访问名称与 `prefers-reduced-motion` 支持。
- **人工键盘/读屏语义走查**：`pnpm a11y:manual` 用键盘完成登录、主题三态、快捷运行、结果 tabs、日志滚动区、窄屏与 reduced-motion 走查，并核验 Chromium 无障碍语义；当前环境没有 NVDA/VoiceOver 音频读屏器，音频复核仍是残余项。详见 [`docs/TOP5_THEME_A11Y.md`](docs/TOP5_THEME_A11Y.md)。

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
# 编辑 .env.local，填写 DEEPSEEK_API_KEY、QWEN_API_KEY（JUDGE_ENGINE=qwen 必需）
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
pnpm smoke:cross-vendor  # 单模型 Qwen / 跨供应商竞速 / 融合冒烟
pnpm smoke:real-fault    # 本地 mock 上游验证真实 HTTP 429/500/401/超时（injected=false）
pnpm a11y                # axe-core：7 路由 × 浅色/深色 WCAG 2 A/AA 审计
pnpm a11y:manual         # 人工键盘走查 + Chromium 无障碍语义，写 manual-a11y-report.json
pnpm e2e                 # Playwright E2E：登录、主题、运行、结果 tabs、报告与日志
pnpm perf:check          # Web Vitals 风格性能预算：TTFB/LCP/CLS/JS 传输体积
pnpm evidence:manifest   # 生成 EVIDENCE_MANIFEST.json（codeCommit/dataset hash/评委元数据）
pnpm archive:runs        # 保留/归档 SQLite 运行记录（默认 dry-run；加 --apply 才删除）
pnpm theme-shot          # 点击切换深色主题并保存 home-dark.png
pnpm tunnel        # 临时公网预览（tunnelmole，随机子域名，依赖本机进程）
```

> 首次运行 `pnpm eval` 会真实消耗 token；当前实验规模为正常 5 次/变体/用例、故障 3 次、尾延迟 3 次、合规 2 次，共约 149 次运行，视网络情况约 30—70 分钟。可通过 `EVAL_SCENARIOS=compliance` 只跑某个场景做快速验证。

### 环境变量

| 变量 | 默认 | 说明 |
|---|---|---|
| `DEEPSEEK_API_KEY` | — | 必填（默认演示环境） |
| `DEEPSEEK_BASE_URL` | `https://api.deepseek.com` | OpenAI 兼容地址 |
| `DEEPSEEK_FLASH_MODEL` / `DEEPSEEK_PRO_MODEL` | `deepseek-flash` / `deepseek-v4-pro` | 模型名可覆盖 |
| `QWEN_API_KEY` / `ZHIPU_API_KEY` | Qwen / GLM | Qwen 是默认首选独立评委与第二供应商；ZHIPU/GLM 用于结构化 fuse 的独立评分，当前证据需要配置 |
| `JUDGE_ENGINE` | `qwen` | 首选独立评委；若它出现在本次候选中，自动回退到独立 active engine（当前 hedge 使用 Pro）；仍重叠才跳过；登录后 `/api/health` 暴露 fallback/overlap |
| `REASONING_EFFORT` | `low` | 演示环境降低推理 token 与延迟 |
| `MAX_INPUT_CHARS` | `12000` | 单次输入上限 |
| `DATABASE_PATH` | `./data/workbench.sqlite` | SQLite 路径 |
| `CIRCUIT_FAILURE_THRESHOLD` / `CIRCUIT_OPEN_MS` | `3` / `30000` | 熔断参数 |
| `RUN_RATE_LIMIT` / `RUN_RATE_WINDOW_MS` | `30` / `60000` | 单 IP 请求限流 |
| `TRUST_PROXY` | `0` | 仅在可信反代覆盖 `X-Real-IP` / `X-Forwarded-For` 时设为 `1`；Compose 已设为 1 |
| `DEMO_ACCESS_CODE` | — | 设置后启用 `/access` 演示口令门禁；**生产环境留空会 fail-closed（503）**，仅本地开发允许留空 |
| `DAILY_RUN_LIMIT` / `DAILY_TOKEN_LIMIT` | `300` / `1000000` | 最近 24h 全局运行次数 / Token 预算上限，`0` 为不限 |
| `BUDGET_RESERVATION_TTL_MS` | `600000` | 并发预算预留的超时清理时间；应大于单次运行 maxDuration |
| `EVAL_SAMPLE_NORMAL` / `EVAL_SAMPLE_FAULT` / `EVAL_SAMPLE_TAIL` / `EVAL_SAMPLE_COMPLIANCE` | `5 / 3 / 3 / 2` | `pnpm eval` 各场景样本数，可按机器与预算覆盖 |
| `*_INPUT_PRICE_PER_M` / `*_OUTPUT_PRICE_PER_M` | — | 可选：配置后显示估算成本 |

> 本机验收 `.env.local` 已将 `DAILY_RUN_LIMIT` / `DAILY_TOKEN_LIMIT` 调整为 `500` / `2000000`，代码默认值仍为较保守的 `300` / `1000000`。

---

## 5. 实验与报告

- **3 组业务用例**：电商上新文案（广告法合规）、合同条款抽取与风险审阅（结构化 JSON）、客服工单分流与安全回复（分类/优先级/政策约束）。
- **5 个变体**：单模型 Pro、单模型 Flash、自动路由、竞速并行、融合评审。
- **场景**：正常、故障注入（主引擎 1.5s 超时）、尾延迟（Pro 2.5s 慢响应）、合规演练（输入极限词）。
- **客观指标**：完成率由规则判定；检查项得分是规则通过比例；延迟为端到端；token 为成本代理。
- **评委抽检**：首选 `JUDGE_ENGINE=qwen`；如果首选评委是候选，则自动使用独立 active engine 回退（hedge 使用 Pro 15 份；既有结构化 fuse 使用 GLM 10 份）。当前共 75 份独立样本，Qwen 50、Pro 15、GLM 10，没有人工盲评。
- **基础设施重试**：正常/尾延迟样本遇网络错误会重跑该样本（不计作模型降级），故障注入样本不重跑。
- **跨供应商冒烟**：当前部署启用 Qwen Plus / GLM-4 Flash；`pnpm smoke:cross-vendor` 会验证单模型 Qwen、跨供应商竞速与融合评审，记录见 [`docs/CROSS_VENDOR_SMOKE.md`](docs/CROSS_VENDOR_SMOKE.md)。
- **真实上游故障 mock**：`pnpm smoke:real-fault` 用本地 HTTP 上游返回真实 429/500/401 与超时（`injected=false`），验证 provider 的错误识别；记录见 [`docs/TOP4_EVIDENCE.md`](docs/TOP4_EVIDENCE.md)。

完整结果、失败样本、证据日志与局限见 [`docs/REPORT.md`](docs/REPORT.md)。  
`/report` 页面读取 `data/experiments.json`，可打印/保存 PDF；`/api/experiments` 可直接下载原始数据。跨供应商冒烟与真实故障 mock 是单独的 `data/cross-vendor-smoke.json`、`data/real-fault-smoke.json`，不混入本轮全量实验数据集。

---

## 6. API

| 方法 | 路径 | 说明 |
|---|---|---|
| `POST` | `/api/run` | 运行一次调度，返回 SSE 事件流（`step` / `result` / `done`） |
| `GET` | `/api/runs` | 运行列表；支持 `limit`、`caseId`、`mode`、`status`、`scenario` |
| `GET` | `/api/runs/:id` | 单次运行详情（含 trace、合规报告、评测） |
| `GET` | `/api/stats` | 运行统计、熔断器、引擎状态 |
| `GET` | `/api/health` | 公开最小健康检查；登录后返回 judge、引擎、熔断器和预算详情 |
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
  experiments.json         本轮三模型实验结果（5/3/3/2，提交物）
  cross-vendor-smoke.json  跨供应商冒烟记录（Qwen / 竞速 / 融合）
  real-fault-smoke.json    真实 HTTP 429/500/401/超时的 mock 上游记录
  workbench.sqlite         运行日志（演示种子；已包含本次实验记录，可清空重跑）
docs/                     架构、部署、报告、演示动线
artifacts/screenshots/     验收截图（含 home-dark.png）
artifacts/a11y-report.json  axe-core 无障碍审计结果
artifacts/manual-a11y-report.json  人工键盘/无障碍语义走查结果
Dockerfile / docker-compose.yml / Caddyfile
```

---

## 8. 部署

推荐：**香港/新加坡轻量云服务器 + Docker Compose + Caddy**，避免大陆服务器 + 域名的 ICP 备案周期；或 **Zeabur / Railway**（挂载持久化卷）。

```bash
# 服务器上
cp .env.example .env
# 编辑 .env，填入 DEEPSEEK_API_KEY、QWEN_API_KEY、DEMO_ACCESS_CODE 与 DOMAIN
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
- CI 的 `quality` job 运行 lint/typecheck/coverage/build 与 secret scan；`browser` job 用 mock provider 启动生产构建，运行 axe 无障碍审计、Playwright E2E 与性能预算。没有 remote 时 CI 只是配置，不等于已执行。
- 单元/集成测试覆盖：合规改写/脱敏/注入、三组用例校验器、路由降级、竞速取消、融合评审、注入输入拦截、访问口令、预算上限与并发预留、SSE 断线取消、真实 HTTP 500/429/超时、hedge/fuse 真实候选与评委故障、跨供应商候选选择、SQLite stats 聚合与日志分页、日志请求竞态、judge 回退诊断。
- API 入参使用 zod；输入长度限制；单 IP 限流（默认 30 次/分钟）；模型 Key 只存在服务端环境变量，不写入日志；反向代理场景设置 `TRUST_PROXY=1` 以使用代理写入的真实 IP。
- 已实现 `/access` 演示口令门禁：设置 `DEMO_ACCESS_CODE` 后覆盖页面与 `/api/*`（`/api/health` 与 `/api/access` 除外）；生产环境未设置口令时 fail-closed（503）。Cookie 在 HTTPS/反代协议下带 `Secure`，并增加基础安全响应头。公开 `/api/health` 仅返回状态；登录后才返回预算、引擎与评委详情。
- 高风险输出在落库前替换为占位符；公开日志中 PII 已脱敏。
- **Key 轮换流程**：在 DeepSeek / 千问 / 智谱控制台生成新 Key → 更新 `.env.local`（不要提交）→ 重启服务 → 撤销旧 Key；密钥只放服务端环境变量。当前演示环境已启用统一口令门禁，生产仍建议管理员独立登录、审计与 IP allowlist。

**已知局限**（详见报告）：

1. 本轮实验已启用 Qwen Plus，并扩展到 5/3/3/2、加入单 Flash 基线、Qwen/Pro/GLM 独立评委覆盖与真实故障 mock；样本量仍有限，没有人工盲评。正常场景所有变体完成率均为 100%，本轮竞速并行 mean/p95 低于单 Flash；故障注入下单 Pro 与单 Flash 均为 0%，多引擎均保持 100%。独立抽检单 Pro 97.1（15 份）、hedge 98.2（15 份）、融合 95.9（15 份）；结构化融合的 GLM 评分基于既有输出、未重跑候选；样本有限且融合成本更高，因此不设为默认。
2. 故障注入为请求级合成故障；Top 4 另加 provider 级真实 HTTP 429/500/401/超时 mock，但尚未覆盖完整生产多引擎端到端上游故障。
3. 样本量已扩展到 5/3/3/2，但仍偏小；p95 接近最大值，结论以工程可用性为主，不宣称统计显著性。
4. 无障碍已完成 axe 自动审计、人工键盘与 Chromium 无障碍语义走查；当前环境没有 NVDA/VoiceOver 音频读屏器，音频播报和真实系统辅助技术仍建议在验收机器上复核。
5. 评委使用 Qwen 首选 + Pro 独立回退 + GLM 结构化 fuse 补评（75 份）；不同评委引擎的绝对分不可直接横向比较；GLM 补评基于既有输出，未重跑结构化 fuse 候选；质量结论仍需结合规则指标与更多样本判断。
6. 当前未配置计价，Token 是成本代理；生产需接入预算与计费。
7. 合规词表为演示级，生产建议接入云内容安全 API 并加人工复核。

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
