import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
import { chromium } from 'playwright-core';
import { loginIfNeeded } from './auth.mjs';

const require = createRequire(import.meta.url);
const axeSource = fs.readFileSync(require.resolve('axe-core/axe.min.js'), 'utf8');
const base = (process.env.BASE_URL || 'http://localhost:3000').replace(/\/+$/, '');
const outFile = path.resolve(process.cwd(), 'artifacts', 'a11y-report.json');
const edgePath =
  process.env.EDGE_PATH ||
  'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe';

const routes = [
  ['home', '/'],
  ['cases', '/cases'],
  ['compare', '/compare'],
  ['report', '/report'],
  ['logs', '/logs'],
  ['admin', '/admin'],
  ['access', '/access'],
];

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
    colorScheme: 'light',
  });
  const page = await context.newPage();
  await loginIfNeeded(page, base);

  const audit = [];
  for (const theme of ['light', 'dark']) {
    for (const [name, route] of routes) {
      await page.goto(`${base}${route}`, { waitUntil: 'networkidle', timeout: 60000 });
      await page.evaluate((value) => localStorage.setItem('nexus-theme', value), theme);
      await page.reload({ waitUntil: 'networkidle', timeout: 60000 });
      await page.waitForTimeout(700);
      await page.addScriptTag({ content: axeSource });
      const results = await page.evaluate(async () => {
        // @ts-expect-error axe is injected in the page.
        return window.axe.run(document, {
          runOnly: { type: 'tag', values: ['wcag2a', 'wcag2aa'] },
        });
      });
      const violations = results.violations.map((violation) => ({
        id: violation.id,
        impact: violation.impact,
        help: violation.help,
        nodes: violation.nodes.length,
        samples: violation.nodes.slice(0, 3).map((node) => node.target.join(' ')),
      }));
      audit.push({ page: name, route, theme, violations });
      const serious = violations.filter((item) => item.impact === 'critical' || item.impact === 'serious');
      console.log(
        `${theme.padEnd(5)} ${name.padEnd(8)} violations=${violations.length} serious=${serious.length}${serious.length ? ' -> ' + serious.map((item) => item.id).join(',') : ''}`,
      );
    }
  }

  const summary = {
    generatedAt: new Date().toISOString(),
    base,
    axeVersion: require('axe-core/package.json').version,
    totalViolations: audit.reduce((sum, item) => sum + item.violations.length, 0),
    seriousViolations: audit.reduce(
      (sum, item) =>
        sum +
        item.violations.filter((violation) => violation.impact === 'critical' || violation.impact === 'serious')
          .length,
      0,
    ),
    pages: audit,
  };
  fs.mkdirSync(path.dirname(outFile), { recursive: true });
  fs.writeFileSync(outFile, `${JSON.stringify(summary, null, 2)}\n`);
  const runtimeFile = path.resolve(process.cwd(), 'data', 'a11y-report.json');
  fs.mkdirSync(path.dirname(runtimeFile), { recursive: true });
  fs.writeFileSync(runtimeFile, `${JSON.stringify(summary, null, 2)}\n`);
  console.log(`[a11y] wrote ${outFile} and ${runtimeFile}`);
} finally {
  await browser.close();
}
