# 前端性能预算

`pnpm perf:check` 使用 Playwright 与浏览器 Performance API 测量三个核心页面的冷加载指标：

```text
/        工作台
/report  对比报告
/logs    调度日志
```

## 指标

| 指标 | 含义 | 默认预算 |
|---|---|---:|
| TTFB | 文档首字节时间 | ≤ 1500ms |
| LCP | 最大内容绘制 | ≤ 2500ms |
| CLS | 累积布局偏移 | ≤ 0.1 |
| JS transfer | 页面脚本传输体积 | ≤ 900KB |

预算可通过环境变量覆盖：`PERF_LCP_MS`、`PERF_CLS`、`PERF_TTFB_MS`、`PERF_JS_BYTES`。

## 运行

```bash
BASE_URL=http://localhost:3000 pnpm perf:check
```

需要先有已登录的演示口令或 `.env.local` 中的 `DEMO_ACCESS_CODE`。脚本会用 API 登录后为每个页面创建独立上下文，禁用浏览器缓存，再读取：

- `performance.getEntriesByType('navigation')`
- `performance.getEntriesByType('resource')`
- `largest-contentful-paint`
- `layout-shift`

结果写入 `artifacts/perf-report.json`；任一页面超出预算时命令以非 0 退出。

## CI

`.github/workflows/ci.yml` 的 `browser` job 在 a11y、E2E 之后运行 `pnpm perf:check`，并将 `artifacts/perf-report.json` 上传到 `browser-evidence` artifact。

因此每次 CI 都会留下：

- TTFB / LCP / CLS / JS 传输量的实际值
- 预算配置
- 是否失败的检查项

## 边界

这是轻量性能冒烟，不是完整 Lighthouse 实验室测试：

- 不包含 INP / TBT 等交互指标；
- 不做 CPU/网络限速；
- 预算用于防回归，不等价于真实用户 RUM；
- 页面在不同机器、CI runner 和网络条件下会有波动。

如果需要更严格的性能验收，可以在同一脚本基础上加 Lighthouse，并把真实用户 Web Vitals 上报到监控系统。
