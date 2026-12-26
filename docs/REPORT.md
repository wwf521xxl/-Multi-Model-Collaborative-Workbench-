# 多模型协同调度台：对比报告

> Assignment 0324 · 报告生成：2026/12/26 11:36:09 · 数据生成：2026/12/25 16:03:45 · 证据清单生成：2026/12/26 11:35:40  
> 在线应用：https://vq9vmc-ip-111-79-187-31.tunnelmole.net  
> 原始数据：[data/experiments.json](../data/experiments.json)  
> 证据清单：代码提交 `37fa0119f34b` · dataset `62150fe9e293` · records 149（清单/报告可能由后续提交承载）  
> 应用内报告：https://vq9vmc-ip-111-79-187-31.tunnelmole.net/report  
> 访问控制：当前入口启用演示口令，口令请向维护者获取。

## 1. 结论先行

- **故障注入下的完成率**：单模型 Pro 0%、单模型 Flash 0% → 多引擎最优 100%。向主引擎注入 1.5s 超时后，单模型 Pro 完成率为 0%，单模型 Flash 基线为 0%；自动路由 100%、竞速并行 100%、融合评审 100%。单模型没有降级路径；自动路由与融合保持可用，竞速并行也保持了完整完成率。多引擎系统仍可通过候选或降级链生成结果，但并行不是万能的。
- **尾延迟**：Pro 注入 2.5s 慢响应后，单模型 Pro p95 为 31.7s；单 Flash（Flash 慢响应）基线 p95 为 16.6s；竞速并行 p95 为 11.5s，相对单 Pro 下降约 64%。代价是竞速会多调用一个模型，Token 成本更高。
- **正常场景**：正常场景下，所有变体的完成率均为 100%。本轮 mean 最低为 竞速并行（5.9s），p95 最低为 竞速并行（11.6s）；单模型 Pro 为 12.9s / 28.1s，单 Flash 为 6.4s / 12.7s，融合为 18.0s / 41.6s。融合评审平均 Token 约为单模型 Pro 的 3.0 倍。多引擎本轮在正常场景也出现更低 mean/p95，但需结合调用数、成本与样本量判断。
- **质量与成本**：评委抽检分上，融合评审比单模型 Pro 低 1 分（96 vs 97）。本轮抽检由 Qwen（首选）、Pro（hedge 回退）与 GLM（结构化 fuse）完成；不同评委引擎的绝对分不直接横向比较，结合更高的 Token 与延迟，本次数据不支持“融合评审在正常场景稳定提升质量”的结论，它更适合作为高风险任务的深度模式。
- **基线说明**：单 Flash 是强单模型快基线（mean 6.4s / p95 12.7s）；本轮 mean/p95 最低的是 竞速并行（5.9s）与 竞速并行（11.6s）。多引擎收益不仅出现在故障/慢响应，也出现在正常场景的竞速延迟；但需结合调用数、成本与样本量判断。
- **合规链路**：合规演练共 2 次运行，2 次触发输入敏感词命中，共 8 处；0 次触发输出侧命中，共 0 处。日志中保留了输入命中、改写、模型调用与输出复检的完整链路。
- **跨供应商冒烟**：当前部署启用了 Qwen Plus / GLM-4 Flash；跨供应商冒烟 3/3 成功（单模型 Qwen、跨供应商竞速、融合评审）。 本轮全量对比实验已在 DeepSeek + Qwen 三模型配置下完成，跨供应商冒烟与全量对照分开记录。

**产品结论**：默认用自动路由；弱网/尾延迟敏感用竞速并行；高风险、需要交叉验证的任务再用融合评审。融合评审不是默认模式：本轮独立评委抽检低于单模型 Pro，且成本与延迟更高。若只看单模型，单 Flash 是强基线；本轮竞速并行 mean/p95 低于单 Flash，但多调用一个模型，是否采用需结合成本与稳定性。多引擎的不可替代价值还包括故障切换与主引擎变慢时的可用性。

## 2. 测试设置

- 本轮实验模型：DeepSeek V4.1 Flash（deepseek-flash） + DeepSeek V4 Pro（deepseek-v4-pro） + 通义千问 Plus（qwen-plus）；GLM-4 Flash 额外作为结构化 fuse 的独立评委，不参与这些既有运行的候选。
- 跨供应商冒烟见第 6.5 节，独立评委与真实故障 mock 见第 6.6 节。
- 用例：电商上新文案与广告法合规、合同条款抽取与风险审阅、客服工单分流与安全回复；合规演练作为补充。
- 变体：单模型 Pro、单模型 Flash、自动路由、竞速并行、融合评审；故障场景含单模型 Pro / 单 Flash / 路由 / 竞速 / 融合，尾延迟场景含单模型 Pro / 单 Flash / 竞速。
- 样本量：正常 5 次/变体/用例；故障 3 次；尾延迟 3 次；合规 2 次。
- 完成率：由固定业务规则判定（格式、关键参数、JSON 字段、合规/安全回复），不是主观“看起来不错”。
- 检查项得分：规则通过比例；评委抽检：正常场景优先使用配置评委（当前 Qwen）；若该评委本身是该次候选，则使用独立引擎回退，仍重叠时跳过抽检。
- 基础设施重试：正常/尾延迟样本遇网络错误会重跑（不计作模型降级）；故障注入样本不重跑。

## 3. 正常场景

| 方案 | Runs | 完成率 | 检查项得分 | p95 延迟 | 平均 Token | 评委抽检 |
|---|---:|---:|---:|---:|---:|---:|
| 单模型 Pro | 15 | 100% | 100 | 28.1s | 1.2k | 97（15 份） |
| 单模型 Flash | 15 | 100% | 100 | 12.7s | 1.7k | 97（15 份） |
| 自动路由 | 15 | 100% | 100 | 27.8s | 2.2k | 96（15 份） |
| 竞速并行 | 15 | 100% | 100 | 11.6s | 1.0k | 98（15 份） |
| 融合评审 | 15 | 100% | 100 | 41.6s | 3.7k | 96（15 份） |

**观察**：正常场景下，所有变体的完成率均为 100%。本轮 mean 最低为 竞速并行（5.9s），p95 最低为 竞速并行（11.6s）；单模型 Pro 为 12.9s / 28.1s，单 Flash 为 6.4s / 12.7s，融合为 18.0s / 41.6s。融合评审平均 Token 约为单模型 Pro 的 3.0 倍。多引擎本轮在正常场景也出现更低 mean/p95，但需结合调用数、成本与样本量判断。

## 4. 故障注入

注入方式：向单模型 Pro、单 Flash 基线 / 路由主引擎 / 竞速与融合的 Flash 候选注入 1.5s 超时。日志标记 `injected=true`。

| 方案 | Runs | 完成率 | 检查项得分 | p95 延迟 | 平均 Token |
|---|---:|---:|---:|---:|---:|
| 单模型 Pro | 9 | 0% | 0 | 1.5s | 0 |
| 单模型 Flash | 9 | 0% | 0 | 1.5s | 0 |
| 自动路由 | 9 | 100% | 100 | 21.6s | 1.4k |
| 竞速并行 | 9 | 100% | 100 | 11.9s | 711 |
| 融合评审 | 9 | 100% | 100 | 32.2s | 1.9k |

**观察**：向主引擎注入 1.5s 超时后，单模型 Pro 完成率为 0%，单模型 Flash 基线为 0%；自动路由 100%、竞速并行 100%、融合评审 100%。单模型没有降级路径；自动路由与融合保持可用，竞速并行也保持了完整完成率。多引擎系统仍可通过候选或降级链生成结果，但并行不是万能的。

## 5. 尾延迟

注入方式：向 Pro 注入 2.5s 慢响应（不是错误），同时为单 Flash 基线向 Flash 注入慢响应，比较单模型与竞速并行的 p95。

| 方案 | Runs | 完成率 | 检查项得分 | p95 延迟 | 平均 Token |
|---|---:|---:|---:|---:|---:|
| 单模型 Pro | 9 | 100% | 100 | 31.7s | 1.3k |
| 单模型 Flash | 9 | 100% | 100 | 16.6s | 1.4k |
| 竞速并行 | 9 | 100% | 100 | 11.5s | 1.2k |

**观察**：Pro 注入 2.5s 慢响应后，单模型 Pro p95 为 31.7s；单 Flash（Flash 慢响应）基线 p95 为 16.6s；竞速并行 p95 为 11.5s，相对单 Pro 下降约 64%。代价是竞速会多调用一个模型，Token 成本更高。

## 6. 合规演练

合规演练共 2 次运行，2 次触发输入敏感词命中，共 8 处；0 次触发输出侧命中，共 0 处。日志中保留了输入命中、改写、模型调用与输出复检的完整链路。

## 6.5 跨供应商冒烟（Top 3）

当前部署已额外启用 Qwen Plus（阿里云）。以下真实调用验证 Qwen 适配器与跨供应商候选策略；原始数据见 [cross-vendor-smoke.json](../data/cross-vendor-smoke.json)，详细记录见 [CROSS_VENDOR_SMOKE.md](CROSS_VENDOR_SMOKE.md)。

| 冒烟场景 | 实际候选 | 结果 | 端到端 | Tokens | 检查项 | 备注 |
|---|---|---|---:|---:|---:|---|
| 单模型 Qwen（copy） | Qwen Plus | 成功 | 5.1s | 445 | 100 | — |
| 竞速并行（copy） | Qwen Plus + V4.1 Flash | 成功 | 4.9s | 445 | 100 | 竞速胜出：Qwen Plus |
| 融合评审（contract） | Qwen Plus + GLM-4 Flash + V4 Pro | 成功 | 19.4s | 4.3k | 100 | 融合 3 份结构化候选：Qwen Plus + GLM-4 Flash + V4 Pro |

**观察**：竞速并行当前候选为 V4.1 Flash + Qwen Plus。融合评审在结构化任务保留 V4 Pro + V4.1 Flash + Qwen Plus 三候选；开放文本任务把 Qwen 作为独立评委并从候选中剔除（当前候选为 Flash + Pro）。竞速中 Flash 被取消是 Qwen 先通过校验后的预期行为，不等同于调用失败。

## 6.6 独立评委与真实故障 mock（Top 4）

- **独立评委**：首选评委为 `JUDGE_ENGINE=qwen`；当首选评委是本次候选时，自动回退到独立的 active engine（hedge 因 Qwen 是候选改由 Pro 评分；既有结构化 fuse 的候选为 Flash/Pro/Qwen，由新增的 GLM 独立评分）。既有结构化 fuse 数据补评后，目前所有正常 fuse 样本都有独立评分。当前评委引擎分布：qwen 50、pro 15、glm 10。
- **防配置回退**：登录后的 `/api/health` 返回配置评委、实际生效评委以及 fallback/overlap 警告；未登录仅返回最小健康状态；`pnpm report` 在 `JUDGE_ENGINE=qwen` 但缺少 `QWEN_API_KEY` 时直接失败，避免生成误导性独立评委结论。
- **单 Flash 基线**：故障与尾延迟场景新增 `single_flash`，与 `single_pro` 并列展示，避免只以 Pro 作为单模型基线。
- **样本扩展**：正常 5 次/变体/用例、故障 3 次、尾延迟 3 次、合规 2 次；原始记录 149 条。独立评委覆盖：单模型 Pro 15、单模型 Flash 15、自动路由 15、竞速并行 15、融合评审 15。

真实上游故障 mock（本地 HTTP 上游，非注入，`injected=false`）：

| 真实上游 mock 场景 | 结果 | 错误码 | HTTP | injected | 延迟 |
|---|---|---|---:|---|---:|
| real-http-429 | error | RATE_LIMITED | 429 | false | 30ms |
| real-http-500 | error | UPSTREAM_500 | 500 | false | 3ms |
| real-timeout | timeout | TIMEOUT | — | false | 154ms |
| real-http-401 | error | UNAUTHORIZED | 401 | false | 3ms |

**边界**：真实故障 mock 验证的是 provider 对真实 HTTP 429/500/401 与超时的识别；它还不是完整的“多引擎 + 生产上游故障”端到端实验。详细记录见 [TOP4_EVIDENCE.md](TOP4_EVIDENCE.md)。

## 6.7 主题切换与无障碍审计（Top 5）

- 默认浅色；导航栏主题按钮在「浅色 → 深色 → 跟随系统」间循环，使用 next-themes，localStorage key 为 nexus-theme。Toast 与 meta[name="theme-color"] 随主题动态更新。
- 深色主题截图：[home-dark.png](../artifacts/screenshots/home-dark.png)。
- axe-core 4.14.1 对 7 个路由 × 浅色/深色两套主题做 WCAG 2 A/AA 自动审计，共 14 次页面审计，当前 total violations=0、serious=0。
- 无障碍补强包括：跳转主内容链接、focus-visible 焦点样式、aria-current/aria-live/aria-pressed、可键盘访问的时间线滚动区域、prefers-reduced-motion 支持；Recharts 图表增加 role=img 与可访问名称，数据表保持等价信息。
- 人工键盘走查见 [manual-a11y-report.json](../artifacts/manual-a11y-report.json)：演示口令登录、skip link、三态主题、结果 tabs、时间线 live region、日志滚动区、720/360 宽度与 reduced-motion 均通过。
- 原始结果见 [a11y-report.json](../artifacts/a11y-report.json)，详细记录见 [TOP5_THEME_A11Y.md](TOP5_THEME_A11Y.md)。
- 边界：当前环境没有 NVDA/VoiceOver 音频读屏器，因此读屏语义用 Chromium 无障碍树/ARIA 属性核验；真实音频读屏器仍建议在验收机器上完成最终人工复核。

## 7. 证据日志

| 证据 | 运行 ID | 说明 |
|---|---|---|
| 多引擎故障切换 | `run_20261225075259_bcfe2fd5` | [查看 trace](https://vq9vmc-ip-111-79-187-31.tunnelmole.net/logs?run=run_20261225075259_bcfe2fd5) |
| 单模型故障失败 | `run_20261225075250_6ecb569e` | [查看 trace](https://vq9vmc-ip-111-79-187-31.tunnelmole.net/logs?run=run_20261225075250_6ecb569e) |
| 敏感词合规演练 | `run_20261225080326_24e6371a` | [查看 trace](https://vq9vmc-ip-111-79-187-31.tunnelmole.net/logs?run=run_20261225080326_24e6371a) |

> 如果上述运行 ID 在部署环境中不存在，请把 `data/workbench.sqlite` 一并部署，或在目标环境重新运行 `pnpm eval`。

## 8. 截图

### 工作台首页

![工作台首页](../artifacts/screenshots/home-full.png)

### 用例库

![用例库](../artifacts/screenshots/cases-full.png)

### 对比实验

![对比实验](../artifacts/screenshots/compare-full.png)

### 对比报告

![对比报告](../artifacts/screenshots/report-full.png)

### 调度日志

![调度日志](../artifacts/screenshots/logs-full.png)

### 故障切换现场（验收截图）

![故障切换现场（验收截图）](../artifacts/screenshots/failover-run.png)

### 敏感词合规现场（验收截图）

![敏感词合规现场（验收截图）](../artifacts/screenshots/compliance-run.png)

### 故障切换日志（验收截图）

![故障切换日志（验收截图）](../artifacts/screenshots/logs-failover.png)

### 公网链接实测

![公网链接实测](../artifacts/screenshots/public-tunnelmole-run.png)

### 跨供应商竞速 trace

![跨供应商竞速 trace](../artifacts/screenshots/cross-vendor-hedge.png)

### 跨供应商融合 trace

![跨供应商融合 trace](../artifacts/screenshots/cross-vendor-fuse.png)

### 访问控制门禁

![访问控制门禁](../artifacts/screenshots/access-gate.png)

### 深色主题切换（Top 5）

![深色主题切换（Top 5）](../artifacts/screenshots/home-dark.png)


## 9. 方法与局限

- 样本量为正常 5 次/变体/用例、故障 3 次、尾延迟 3 次、合规 2 次；仍不算大样本，p95 接近最大值，结论以工程可用性为主，不宣称统计显著性。
- 本轮实验模型为 DeepSeek V4.1 Flash / V4 Pro + Qwen Plus；GLM-4 Flash 作为结构化 fuse 的独立评委。原始记录共 149 条。
- 故障注入仍是请求级合成故障；Top 4 增加了 provider 级真实 HTTP 429/500/401/超时 mock，但尚未覆盖完整生产多引擎端到端真实故障。
- 评委使用 Qwen（独立首选）、Pro（hedge 独立回退）与 GLM（既有结构化 fuse 独立评分），共 75 份样本；不同评委引擎的绝对分不可直接横向比较；结构化 fuse 的 GLM 评分基于既有候选输出，没有重新运行候选；没有人工盲评。评委抽检分不作为唯一证据。
- 未配置计价，Token 是成本代理指标。
- 本地合规词表为演示级；生产建议接入云内容安全 API 与人工复核。
- 无障碍审计为 axe-core 自动化 WCAG 2 A/AA 检查（当前 0 violations）；已完成人工键盘与 Chromium 无障碍语义走查，但当前环境没有 NVDA/VoiceOver 音频读屏器，深色系统模式和音频读屏器仍建议在验收机器复核。

## 10. 复现

```bash
cp .env.example .env.local
# 填写 DEEPSEEK_API_KEY / QWEN_API_KEY，JUDGE_ENGINE=qwen
pnpm install
pnpm eval
pnpm smoke:cross-vendor
pnpm smoke:real-fault
pnpm checkpoint
pnpm dev
# 打开 /、/compare、/logs、/report
```

---

*本报告由 `scripts/report.mjs` 根据 `data/experiments.json` 生成；应用内 `/report` 页面展示同一份数据的可视化版本。*
