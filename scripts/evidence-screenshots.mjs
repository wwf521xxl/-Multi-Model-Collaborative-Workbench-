import fs from 'node:fs';
import path from 'node:path';
import { chromium } from 'playwright-core';
import { loginIfNeeded } from './auth.mjs';

const base = process.env.BASE_URL || 'http://localhost:3000';
const outDir = path.resolve(process.cwd(), 'artifacts', 'screenshots');
const edgePath =
  process.env.EDGE_PATH ||
  'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe';

fs.mkdirSync(outDir, { recursive: true });

const browser = await chromium.launch({
  executablePath: edgePath,
  headless: true,
  args: ['--no-sandbox', '--disable-gpu'],
});

try {
  const context = await browser.newContext({
    viewport: { width: 1440, height: 1000 },
    deviceScaleFactor: 1,
    locale: 'zh-CN',
    timezoneId: 'Asia/Shanghai',
  });

  async function capture(target, name) {
    await target.evaluate(() => window.scrollTo(0, 0));
    await target.waitForTimeout(350);
    await target.screenshot({
      path: path.join(outDir, name),
      fullPage: true,
      animations: 'disabled',
      caret: 'hide',
    });
  }

  const page = await context.newPage();
  await loginIfNeeded(page, base);
  await page.goto(base, { waitUntil: 'networkidle', timeout: 60000 });
  await page.waitForTimeout(1200);

  // 1) sensitive-word compliance run
  await page.getByRole('button', { name: /敏感词演示/ }).click();
  await page.getByRole('heading', { name: '调度结果' }).waitFor({ timeout: 120000 });
  await page.waitForTimeout(900);
  await capture(page, 'compliance-run.png');
  console.log('[evidence] compliance-run');

  await page.getByRole('button', { name: /合规报告/ }).click();
  await page.waitForTimeout(700);
  await capture(page, 'compliance-tab.png');
  console.log('[evidence] compliance-tab');

  // 2) injected primary timeout + automatic fallback
  await page.getByRole('button', { name: /故障切换/ }).click();
  await page.getByText('INJECTED_TIMEOUT', { exact: false }).first().waitFor({ timeout: 180000 });
  await page.getByRole('heading', { name: '调度结果' }).waitFor({ timeout: 180000 });
  await page.waitForTimeout(900);
  await capture(page, 'failover-run.png');
  console.log('[evidence] failover-run');

  // 3) the same fault run in the audit log page
  const logs = await context.newPage();
  await logs.goto(`${base}/logs`, { waitUntil: 'networkidle', timeout: 60000 });
  await logs.waitForTimeout(1800);
  await logs.getByText('INJECTED_TIMEOUT', { exact: false }).first().waitFor({ timeout: 60000 });
  await capture(logs, 'logs-failover.png');
  console.log('[evidence] logs-failover');

  await logs.close();
  await page.close();
} finally {
  await browser.close();
}
