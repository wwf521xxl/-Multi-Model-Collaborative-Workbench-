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
- Recharts 图表外层增加 `role="img"` 和可访问名称；图表下方保留等价的数值表格，避免读屏器只遇到无名称的 `application` SVG。

## 3. 自动审计

- 工具：`axe-core 4.14.1`，WCAG 2 A/AA tags。
- 覆盖：`/`、`/cases`、`/compare`、`/report`、`/logs`、`/admin`、`/access` × 浅色/深色，共 14 次页面审计。
- 结果：**14/14 次 0 violations，0 serious**。
- 原始结果：[`artifacts/a11y-report.json`](../artifacts/a11y-report.json)。
- 审计脚本：`node scripts/a11y-audit.mjs`（`pnpm a11y`），脚本会先登录，再按主题设置 localStorage 后重新加载页面审计。

## 4. 人工键盘 / 无障碍语义走查（P0-3）

本次实际用 Edge + 键盘操作走查，并读取 Chromium 无障碍语义；当前运行环境没有安装 NVDA/VoiceOver，音频读屏器复核仍是残余项。

- 登录：`/access` 初始焦点在演示口令输入框，键盘输入后 Enter 提交；失败提示有 `role="alert"`。
- 跳过链接：首页第一次 Tab 聚焦「跳到主要内容」，Enter 后焦点落到 `main-content`。
- 主题按钮：Tab 可达，Enter 后按「浅色 → 深色 → 跟随系统」循环；`aria-label` 与 `html` class、localStorage 同步。
- 运行：快捷动作「自动路由」可由键盘触发；结果出现后，5 个结果 tab 使用 `aria-pressed`，键盘可切换。
- 时间线：`role="log"`、`aria-label="调度步骤时间线"`、`aria-live="polite"`；日志页滚动区域 `tabindex=0`、`role="region"` 可键盘访问。
- 布局：720 与 360 CSS 宽度下首页无横向溢出；`prefers-reduced-motion` 下动画/过渡计算值接近 0。
- 图表：4 个 Recharts SVG 原先是无名称的 `application` 角色；已加外层 `role="img"` + 可访问名称，保留数据表作为等价文本。

完整结果：[`artifacts/manual-a11y-report.json`](../artifacts/manual-a11y-report.json)；脚本：`node scripts/a11y-walkthrough.mjs`（`pnpm a11y:manual`）。运行时报告同时同步到 `data/manual-a11y-report.json`，供应用内报告读取。

## 5. 边界

- axe 是自动化规则审计，不等于完整的人工键盘/读屏器可用性验收。
- 已做人工键盘和 Chromium 无障碍语义走查；当前环境没有 NVDA/VoiceOver 音频读屏器，音频播报、语音节奏和真实操作系统辅助技术仍建议在验收机器上复核。
- 数据页内容会随实验数据变化；截图与审计结果对应当前提交的 149 条全量实验数据。
- 主题切换的 `system` 模式已验证切换/持久化，但操作系统层面的系统主题联动仍建议在目标验收机器上复核一次。

## 6. 复现

```bash
pnpm a11y
pnpm a11y:manual
pnpm theme-shot
```
