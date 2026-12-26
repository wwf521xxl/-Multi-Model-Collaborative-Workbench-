# FDE 0324 提交清单

## 1. 在线应用

- 应用地址：<https://wwfxxl.bond>
- 访问控制：启用演示口令；验收时单独提供给评审，不写入本文件
- 应用内对比报告：<https://wwfxxl.bond/report>
- 公开健康检查：<https://wwfxxl.bond/api/health>
- 源码仓库：<https://github.com/wwf521xxl/-Multi-Model-Collaborative-Workbench->

## 2. 三组真实业务测试任务

三组用例都使用真实模型调用，完成率由固定业务校验规则判定。

| 用例 | 典型任务 | 正常场景 | 故障注入 | 尾延迟 |
|---|---|---|---|---|
| `copy` 电商文案 | 上新文案、卖点、广告法合规 | 5 个模式均为 5/5 | 单 Pro/Flash 0/3；路由/竞速/融合 3/3 | 单 Pro/Flash/竞速均 3/3 |
| `contract` 合同抽取 | 合同条款与风险字段抽取 | 5 个模式均为 5/5 | 单 Pro/Flash 0/3；路由/竞速/融合 3/3 | 单 Pro/Flash/竞速均 3/3 |
| `ticket` 客服工单 | 工单分流、风险判断与安全回复 | 5 个模式均为 5/5 | 单 Pro/Flash 0/3；路由/竞速/融合 3/3 | 单 Pro/Flash/竞速均 3/3 |

补充合规演练：2 次输入敏感词命中，共 8 处，输出侧 0 命中。

完整聚合结果见 [REPORT.md](REPORT.md) 和 [TOP4_EVIDENCE.md](TOP4_EVIDENCE.md)，原始记录见 [data/experiments.json](../data/experiments.json)。

## 3. 对比报告

- [docs/REPORT.md](REPORT.md)：总报告
- [docs/TOP4_EVIDENCE.md](TOP4_EVIDENCE.md)：独立评委、真实故障 mock、跨供应商证据
- [docs/CROSS_VENDOR_SMOKE.md](CROSS_VENDOR_SMOKE.md)：4 模型跨供应商冒烟
- [docs/PERFORMANCE.md](PERFORMANCE.md)：TTFB / LCP / CLS / JS 传输预算
- [docs/TOP5_THEME_A11Y.md](TOP5_THEME_A11Y.md)：主题与无障碍证据

核心证明：

- 故障注入下，单模型 Pro / Flash 完成率 0%，路由 / 竞速 / 融合均为 100%。
- 尾延迟场景下，单 Pro p95 为 31.7s，竞速并行降至 11.5s，下降约 64%。
- 正常场景竞速并行相对单 Flash 有小幅提升，但不夸大为所有场景都更快。
- 独立评委不用于证明“质量一定更好”，融合评审质量没有优势。

## 4. 容灾切换与合规日志

在应用内打开以下运行记录，查看完整 trace、注入标记、降级链和合规处理：

- 多引擎故障切换：`run_20261225075259_bcfe2fd5`
- 单模型故障失败对照：`run_20261225075250_6ecb569e`
- 敏感词合规演练：`run_20261225080326_24e6371a`

也可直接使用：

```text
https://wwfxxl.bond/logs?run=run_20261225075259_bcfe2fd5
```

截图证据：

- [failover-run.png](../artifacts/screenshots/failover-run.png)
- [logs-failover.png](../artifacts/screenshots/logs-failover.png)
- [compliance-run.png](../artifacts/screenshots/compliance-run.png)
- [cross-vendor-hedge.png](../artifacts/screenshots/cross-vendor-hedge.png)
- [cross-vendor-fuse.png](../artifacts/screenshots/cross-vendor-fuse.png)

真实上游故障 mock 记录：[data/real-fault-smoke.json](../data/real-fault-smoke.json)。

## 5. 演示数据

- [data/experiments.json](../data/experiments.json)：149 条最终实验数据
- [data/workbench.sqlite](../data/workbench.sqlite)：运行记录、judge_scores 与 trace
- [data/EVIDENCE_MANIFEST.json](../data/EVIDENCE_MANIFEST.json)：证据清单
- 应用内 `/logs`：可筛选、查看单条运行 trace 与模型原始输出

## 6. 工程与部署规范

- [README.md](../README.md)：启动、环境变量、架构、命令
- [docs/DEPLOYMENT.md](DEPLOYMENT.md)：Docker Compose + Caddy 部署与上线验证
- [docs/ARCHITECTURE.md](ARCHITECTURE.md)：调度、降级、熔断、合规与评委设计
- [docs/DEMO_SCRIPT.md](DEMO_SCRIPT.md)：5 分钟演示动线
- GitHub Actions CI：quality / browser 两个 job 均已通过
- 测试：17 个文件、63 个测试
- 性能预算：TTFB ≤ 1500ms、LCP ≤ 2500ms、CLS ≤ 0.1、JS ≤ 900KB
- 无障碍：axe 14/14、0 violations / 0 serious

## 7. 验收演示顺序建议

1. 打开 <https://wwfxxl.bond>，输入演示口令登录。
2. 首页执行一次电商文案自动路由或竞速调度。
3. 展示结果 tabs、trace 时间线和合规报告。
4. 打开 `/logs`，展示故障切换记录 `run_20261225075259_bcfe2fd5`。
5. 打开 `/report`，展示正常 / 故障 / 尾延迟对比与独立评委结果。
6. 展示 `/docs/REPORT.md`、CI 和部署说明。
