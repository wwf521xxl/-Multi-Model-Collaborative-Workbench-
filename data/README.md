# 演示数据说明

这个目录包含演示数据与运行时证据：

- `experiments.json`：由 `pnpm eval` 生成的对比实验聚合与原始记录；`/compare`、`/report` 与 `/api/experiments` 读取它。
- `cross-vendor-smoke.json`：`pnpm smoke:cross-vendor` 生成的跨供应商冒烟记录（Qwen 单模型 / Flash+Qwen 竞速 / Pro+Flash+Qwen 融合）。
- `real-fault-smoke.json`：`pnpm smoke:real-fault` 生成的本地 mock 上游记录，覆盖真实 HTTP 429/500/401 与超时（`injected=false`）。
- `a11y-report.json` / `manual-a11y-report.json`：`pnpm a11y` / `pnpm a11y:manual` 的审计结果运行时副本，供 `/report` 的应用内证据卡读取；权威文件仍在 `artifacts/`。
- `EVIDENCE_MANIFEST.json`：`pnpm evidence:manifest` 生成的证据清单，包含代码提交（`codeCommit`）、数据集 hash、评委/模型配置与证据文件 hash；是 `/report` 证据卡与 `docs/REPORT.md` 的溯源入口。
- `workbench.sqlite`：由应用运行时写入的 SQLite 运行记录；`/logs` 与 `/api/runs` 读取它。除 `runs`/`feedback` 外还包含 `judge_scores`（独立评委评分与元数据，主键包含 `source` 以区分评测与重评）和 `budget_reservations`（并发预算预留，运行结束后释放）。`runs` 保留 `fallback`/`compliance_hits` 派生列，使首页统计不再全表解析 trace/compliance JSON。为了验收现场可直接看到日志，仓库中保留了一份由本次实验生成的演示库。
- `archive/`：`pnpm archive:runs` 写入的归档 JSON；默认只做 dry-run，支持 `--older-than-days=30` 或 `--keep=500`，`--apply` 后才会从 SQLite 删除对应 runs/judge_scores/feedback。

## 重新生成

```bash
# 1) 可选：清空旧数据（会删除日志与反馈）
# rm data/workbench.sqlite data/workbench.sqlite-*

# 2) 运行对比实验（真实调用模型，耗时较长）
pnpm eval

# 3) 跨供应商冒烟与真实上游 mock（需要 QWEN_API_KEY 与可用的本地/公网服务）
pnpm smoke:cross-vendor
pnpm smoke:real-fault

# 4) 无障碍自动审计与人工键盘走查
pnpm a11y
pnpm a11y:manual

# 5) 生成证据清单（manifest 会记录代码提交和全部证据 hash）
pnpm evidence:manifest

# 6) 查看保留/归档计划（默认 dry-run；确认后再加 --apply）
pnpm archive:runs -- --keep=500

# 7) 合并 WAL 到主库，方便复制/提交
pnpm checkpoint
```

注意：

1. 三组业务用例是**高仿真脱敏样例**，不是真实客户数据；接入真实数据时请替换 `src/lib/cases.ts` 中的输入与验收规则，并完成隐私/合规评审。
2. 仓库中的 SQLite 是演示种子；生产环境应挂载持久卷，并定期 checkpoint/备份。
3. `experiments.json` 由脚本覆盖写入；如需保留多组实验结果，请自行复制改名。
4. 当前实验样本量：正常 5 次/变体/用例、故障 3 次、尾延迟 3 次、合规 2 次；调整 `SAMPLE_SIZES` 可改变规模，但请同步更新报告中的样本量描述。
