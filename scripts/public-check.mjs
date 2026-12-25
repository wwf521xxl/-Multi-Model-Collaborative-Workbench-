import path from 'node:path';
import { chromium } from 'playwright-core';
import { loginIfNeeded } from './auth.mjs';

const base = (process.env.BASE_URL || 'http://localhost:3000').replace(/\/+$/, '');
const outFile = path.resolve(process.cwd(), 'artifacts', 'screenshots', 'public-tunnelmole-run.png');
const edgePath =
  process.env.EDGE_PATH ||
  'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe';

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
  const page = await context.newPage();
  await loginIfNeeded(page, base);
  await page.goto(`${base}/`, { waitUntil: 'networkidle', timeout: 120000 });
  await page.getByRole('button', { name: /敏感词演示/ }).click();
  await page.getByRole('heading', { name: '调度结果' }).waitFor({ timeout: 180000 });
  await page.waitForTimeout(900);
  await page.evaluate(() => window.scrollTo(0, 0));
  await page.waitForTimeout(350);
  await page.screenshot({ path: outFile, fullPage: true, animations: 'disabled', caret: 'hide' });
  console.log(`[public-check] ${base} -> ${outFile}`);
} finally {
  await browser.close();
}
