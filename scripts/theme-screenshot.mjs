import { chromium } from 'playwright-core';
import { loginIfNeeded } from './auth.mjs';

const base = (process.env.BASE_URL || 'http://localhost:3000').replace(/\/+$/, '');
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
  await page.goto(`${base}/`, { waitUntil: 'networkidle' });
  await page.getByRole('button', { name: /切换主题/ }).click();
  await page.waitForTimeout(700);
  const htmlClass = await page.locator('html').getAttribute('class');
  const stored = await page.evaluate(() => localStorage.getItem('nexus-theme'));
  await page.screenshot({ path: 'artifacts/screenshots/home-dark.png', fullPage: true });
  console.log(`[theme] html class=${htmlClass} localStorage=${stored}`);
  if (!htmlClass?.includes('dark')) {
    throw new Error('Theme toggle did not apply dark class');
  }
} finally {
  await browser.close();
}
