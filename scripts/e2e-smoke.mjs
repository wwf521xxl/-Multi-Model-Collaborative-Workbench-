import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import dotenv from 'dotenv';
import { loginIfNeeded } from './auth.mjs';
import { launchBrowser } from './browser.mjs';

dotenv.config({ path: path.resolve(process.cwd(), '.env.local'), quiet: true });

const base = (process.env.BASE_URL || 'http://localhost:3000').replace(/\/+$/, '');

const browser = await launchBrowser();
try {
  const context = await browser.newContext({
    viewport: { width: 1440, height: 1000 },
    deviceScaleFactor: 1,
    locale: 'zh-CN',
    timezoneId: 'Asia/Shanghai',
    colorScheme: 'light',
  });
  const page = await context.newPage();
  await loginIfNeeded(page, base);

  await page.goto(`${base}/`, { waitUntil: 'networkidle', timeout: 60000 });
  assert.equal(await page.getByRole('link', { name: '跳到主要内容' }).count(), 1);
  assert.equal(await page.getByRole('button', { name: /切换主题/ }).count(), 1);

  await page.getByRole('button', { name: /切换主题/ }).click();
  await page.waitForTimeout(300);
  assert.match((await page.locator('html').getAttribute('class')) || '', /dark/);
  await page.evaluate(() => localStorage.setItem('nexus-theme', 'light'));
  await page.reload({ waitUntil: 'networkidle' });

  await page.getByRole('button', { name: /自动路由.*电商文案/ }).click();
  await page.getByRole('button', { name: '最终结果', exact: true }).waitFor({ timeout: 60000 });
  await page.getByRole('button', { name: /^调度时间线\s+\d+$/ }).click();
  const logs = page.getByRole('log');
  assert.ok((await logs.count()) >= 1);
  assert.match((await logs.first().getAttribute('aria-live')) || '', /polite/);

  await page.goto(`${base}/report`, { waitUntil: 'networkidle' });
  assert.match(await page.locator('body').innerText(), /跨供应商、真实故障与无障碍证据/);

  await page.goto(`${base}/logs`, { waitUntil: 'networkidle' });
  assert.equal(await page.locator('[aria-label="调度时间线滚动区域"]').count(), 1);

  const screenshot = path.resolve(process.cwd(), 'artifacts', 'screenshots', 'e2e-run.png');
  fs.mkdirSync(path.dirname(screenshot), { recursive: true });
  await page.goto(`${base}/`, { waitUntil: 'networkidle' });
  await page.screenshot({ path: screenshot, fullPage: true, animations: 'disabled', caret: 'hide' });

  console.log(`[e2e] login/theme/run/report/logs passed -> ${screenshot}`);
} finally {
  await browser.close();
}
