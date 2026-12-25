import fs from 'node:fs';
import path from 'node:path';
import { chromium } from 'playwright-core';
import { loginIfNeeded } from './auth.mjs';

const base = process.env.BASE_URL || 'http://localhost:3000';
const outDir = path.resolve(process.cwd(), 'artifacts', 'screenshots');
const edgePath =
  process.env.EDGE_PATH ||
  'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe';

const pages = [
  ['home-full', '/'],
  ['cases-full', '/cases'],
  ['compare-full', '/compare'],
  ['report-full', '/report'],
  ['logs-full', '/logs'],
  ['admin-full', '/admin'],
];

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

  const authPage = await context.newPage();
  await loginIfNeeded(authPage, base);
  await authPage.close();

  for (const [name, route] of pages) {
    const page = await context.newPage();
    try {
      await page.goto(`${base}${route}`, { waitUntil: 'networkidle', timeout: 60000 });
      await page.waitForTimeout(1600);
      const file = path.join(outDir, `${name}.png`);
      await page.screenshot({
        path: file,
        fullPage: true,
        animations: 'disabled',
        caret: 'hide',
      });
      console.log(`[screenshot] ${name} -> ${file}`);
    } catch (error) {
      console.error(`[screenshot] ${name} failed:`, error instanceof Error ? error.message : error);
    } finally {
      await page.close();
    }
  }
} finally {
  await browser.close();
}
