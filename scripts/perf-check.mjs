import fs from 'node:fs';
import path from 'node:path';
import dotenv from 'dotenv';
import { launchBrowser } from './browser.mjs';

dotenv.config({ path: path.resolve(process.cwd(), '.env.local'), quiet: true });

const base = (process.env.BASE_URL || 'http://localhost:3000').replace(/\/+$/, '');
const pages = ['/', '/report', '/logs'];
const budgets = {
  lcpMs: Number(process.env.PERF_LCP_MS || 2500),
  cls: Number(process.env.PERF_CLS || 0.1),
  ttfbMs: Number(process.env.PERF_TTFB_MS || 1000),
  jsTransferBytes: Number(process.env.PERF_JS_BYTES || 900_000),
};

async function getAccessCookie() {
  const code = (process.env.DEMO_ACCESS_CODE || '').trim();
  if (!code) return null;
  const response = await fetch(`${base}/api/access`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ code }),
  });
  if (!response.ok) throw new Error(`access login failed (HTTP ${response.status})`);
  const value = response.headers.get('set-cookie');
  if (!value) return null;
  const [nameValue] = value.split(';');
  const separator = nameValue.indexOf('=');
  return {
    name: nameValue.slice(0, separator),
    value: nameValue.slice(separator + 1),
  };
}

const browser = await launchBrowser();
const cookie = await getAccessCookie();
const results = [];
const failures = [];

try {
  for (const route of pages) {
    const context = await browser.newContext({
      viewport: { width: 1440, height: 1000 },
      deviceScaleFactor: 1,
      locale: 'zh-CN',
      timezoneId: 'Asia/Shanghai',
      colorScheme: 'light',
    });
    await context.addInitScript(() => {
      window.__perfMetrics = { lcp: 0, cls: 0 };
      try {
        new PerformanceObserver((list) => {
          for (const entry of list.getEntries()) {
            window.__perfMetrics.lcp = Math.max(window.__perfMetrics.lcp || 0, entry.startTime || 0);
          }
        }).observe({ type: 'largest-contentful-paint', buffered: true });
        new PerformanceObserver((list) => {
          for (const entry of list.getEntries()) {
            if (!entry.hadRecentInput) window.__perfMetrics.cls += entry.value || 0;
          }
        }).observe({ type: 'layout-shift', buffered: true });
      } catch {
        // Older browsers may not support these entry types; keep the defaults.
      }
    });
    if (cookie) await context.addCookies([{ ...cookie, url: base }]);

    const page = await context.newPage();
    const client = await context.newCDPSession(page);
    await client.send('Network.setCacheDisabled', { cacheDisabled: true });
    await page.goto(`${base}${route}`, { waitUntil: 'networkidle', timeout: 60000 });
    await page.waitForTimeout(800);
    const metrics = await page.evaluate(() => {
      const navigation = performance.getEntriesByType('navigation')[0];
      const resources = performance.getEntriesByType('resource');
      const sum = (filter) =>
        resources.filter(filter).reduce((total, item) => total + (item.transferSize || 0), 0);
      const js = sum((item) => item.initiatorType === 'script');
      const css = sum((item) => item.initiatorType === 'link' || item.initiatorType === 'css');
      const total = sum(() => true);
      const perf = window.__perfMetrics || { lcp: 0, cls: 0 };
      return {
        ttfbMs: navigation ? Math.max(0, navigation.responseStart - navigation.startTime) : null,
        domContentLoadedMs: navigation ? navigation.domContentLoadedEventEnd - navigation.startTime : null,
        loadMs: navigation ? navigation.loadEventEnd - navigation.startTime : null,
        fcpMs: performance.getEntriesByName('first-contentful-paint')[0]?.startTime ?? null,
        lcpMs: perf.lcp || null,
        cls: Number(perf.cls || 0),
        jsTransferBytes: js,
        cssTransferBytes: css,
        totalTransferBytes: total,
        resourceCount: resources.length,
      };
    });

    const pageFailures = [];
    if (metrics.lcpMs !== null && metrics.lcpMs > budgets.lcpMs) pageFailures.push('lcp');
    if (metrics.cls > budgets.cls) pageFailures.push('cls');
    if (metrics.ttfbMs !== null && metrics.ttfbMs > budgets.ttfbMs) pageFailures.push('ttfb');
    if (metrics.jsTransferBytes > budgets.jsTransferBytes) pageFailures.push('jsBytes');
    if (pageFailures.length) failures.push({ route, checks: pageFailures, metrics });
    results.push({ route, metrics, failures: pageFailures });
    console.log(
      `[perf] ${route.padEnd(8)} ttfb=${metrics.ttfbMs?.toFixed(0)}ms lcp=${metrics.lcpMs?.toFixed(0) ?? 'n/a'}ms cls=${metrics.cls.toFixed(4)} js=${(metrics.jsTransferBytes / 1024).toFixed(1)}KB`,
    );
    await context.close();
  }

  const report = {
    generatedAt: new Date().toISOString(),
    base,
    budgets,
    pages: results,
    failures,
  };
  const outFile = path.resolve(process.cwd(), 'artifacts', 'perf-report.json');
  fs.mkdirSync(path.dirname(outFile), { recursive: true });
  fs.writeFileSync(outFile, `${JSON.stringify(report, null, 2)}\n`);
  console.log(`[perf] wrote ${outFile}`);
  if (failures.length) {
    console.error(`[perf] budget failures: ${JSON.stringify(failures.map((item) => ({ route: item.route, checks: item.checks })))}`);
    process.exitCode = 1;
  }
} finally {
  await browser.close();
}
