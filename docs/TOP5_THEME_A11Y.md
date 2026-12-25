# Top 5 主题切换与无障碍审计记录

## 1. 主题切换

- 主题管理器：`next-themes`，默认 **浅色**，支持 **浅色 / 深色 / 跟随系统** 三态。
- 切换入口：导航栏右侧的主题按钮；每点击一次在「浅色 → 深色 → 跟随系统」之间循环。
- 持久化：localStorage key 为 `nexus-theme`；`<html>` 使用 `dark` class 应用深色 token。
- 动态组件：
  - Toast 使用 `resolvedTheme` 设置 Sonner 的 `theme`，不再硬编码 `light`；
  - 页面 `meta[name="theme-color"]` 随主题更新（浅色 `#f5f7fb` / 深色 `#04070d`）。
- 截图：`artifacts/screenshots/home-dark.png`（点击切换按钮后验证 `html.dark` 与 localStorage，再截图）。

## 2. 无障碍与对比度修复

- 语义 token 的浅色 `--muted-foreground` 从 `#64748b` 调深为 `#475569`，解决 `#64748b` 在 `#f1f5f9` 上只有 4.34:1 的问题。
- 清理小字号文字上的低透明度类（如 `text-muted-foreground/80`、`text-info/70`），避免实际对比度低于 4.5:1。
- 增加全局键盘焦点可见样式（`focus-visible`）；未配置引擎卡片不再整体 `opacity-60`，改用虚线边框区分。
- 增加「跳到主要内容」skip link；给 `/logs` 中的时间线滚动区域增加键盘焦点与 `role="region"`。
- 导航当前页使用 `aria-current="page"`；结果页 tab 使用 `aria-pressed`；调度时间线使用 `role="log"` + `aria-live="polite"`。
- 全局支持 `prefers-reduced-motion: reduce`，关闭动画/过渡。

## 3. 自动审计

- 工具：`axe-core 4.14.1`，WCAG 2 A/AA tags。
- 覆盖：`/`、`/cases`、`/compare`、`/report`、`/logs`、`/admin`、`/access` × 浅色/深色，共 14 次页面审计。
- 结果：**14/14 次 0 violations，0 serious**。
- 原始结果：[`artifacts/a11y-report.json`](../artifacts/a11y-report.json)。
- 审计脚本：`node scripts/a11y-audit.mjs`（`pnpm a11y`），脚本会先登录，再按主题设置 localStorage 后重新加载页面审计。

## 4. 边界

- axe 是自动化规则审计，不等于完整的人工键盘/读屏器可用性验收。
- 数据页内容会随实验数据变化；截图与审计结果对应当前提交的 149 条全量实验数据。
- 主题切换的 `system` 模式只验证了切换/持久化路径；操作系统层面仍建议在目标验收机器上复核一次。

## 5. 复现

```bash
pnpm a11y
pnpm theme-shot
```
