import fs from 'node:fs';
import path from 'node:path';
import dotenv from 'dotenv';
import { chromium } from 'playwright-core';

dotenv.config({ path: path.resolve(process.cwd(), '.env.local'), quiet: true });

const base = (process.env.BASE_URL || 'http://localhost:3000').replace(/\/+$/, '');
const outFile = path.resolve(process.cwd(), 'artifacts', 'manual-a11y-report.json');
const edgePath =
  process.env.EDGE_PATH ||
  'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe';
const accessCode = (process.env.DEMO_ACCESS_CODE || '').trim();

async function activeDescription(page) {
  return page.evaluate(() => {
    const element = document.activeElement;
    if (!(element instanceof HTMLElement)) return null;
    const role = element.getAttribute('role');
    const ariaLabel = element.getAttribute('aria-label');
    const text = (element.innerText || element.textContent || '').replace(/\s+/g, ' ').trim();
    const rect = element.getBoundingClientRect();
    return {
      tag: element.tagName.toLowerCase(),
      id: element.id || undefined,
      role: role || undefined,
      name: ariaLabel || text.slice(0, 120),
      href: element.getAttribute('href') || undefined,
      pressed: element.getAttribute('aria-pressed') || undefined,
      current: element.getAttribute('aria-current') || undefined,
      outlined: getComputedStyle(element).outlineStyle,
      boxShadow: getComputedStyle(element).boxShadow !== 'none',
      visible: rect.width > 0 && rect.height > 0,
    };
  });
}

async function tabOrder(page, limit) {
  const order = [];
  for (let i = 0; i < limit; i += 1) {
    await page.keyboard.press('Tab');
    const active = await activeDescription(page);
    if (!active) break;
    order.push(active);
  }
  return order;
}

async function findFocusBy(page, predicate, limit = 160) {
  for (let i = 0; i < limit; i += 1) {
    const active = await activeDescription(page);
    if (active && predicate(active)) return { active, tabs: i + 1 };
    await page.keyboard.press('Tab');
    await page.waitForTimeout(30);
  }
  return { active: await activeDescription(page), tabs: limit };
}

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

  await page.goto(`${base}/access`, { waitUntil: 'networkidle', timeout: 60000 });
  const loginInitial = await activeDescription(page);
  if (!accessCode) throw new Error('DEMO_ACCESS_CODE is required for the keyboard login walkthrough');
  await page.keyboard.type(accessCode);
  await page.keyboard.press('Enter');
  await page.waitForURL((url) => !url.pathname.startsWith('/access'), { timeout: 30000 });
  await page.waitForLoadState('networkidle');

  const login = {
    initialFocus: loginInitial,
    submittedWithEnter: true,
    landedPath: new URL(page.url()).pathname,
  };

  await page.goto(`${base}/`, { waitUntil: 'networkidle', timeout: 60000 });
  await page.keyboard.press('Tab');
  const skip = await activeDescription(page);
  await page.keyboard.press('Enter');
  await page.waitForTimeout(300);
  const skipResult = await page.evaluate(() => ({
    activeId: document.activeElement?.id || null,
    mainFocused: document.activeElement?.id === 'main-content',
  }));

  await page.goto(`${base}/`, { waitUntil: 'networkidle', timeout: 60000 });
  const homeFocus = await tabOrder(page, 45);

  await page.goto(`${base}/`, { waitUntil: 'networkidle', timeout: 60000 });
  const themeStates = [];
  for (let step = 0; step < 4; step += 1) {
    const found = await findFocusBy(page, (item) => (item.name || '').startsWith('切换主题'), 30);
    if (!found.active || !(found.active.name || '').startsWith('切换主题')) break;
    const before = {
      focus: found.active,
      lab: await page.locator('html').getAttribute('class'),
      stored: await page.evaluate(() => localStorage.getItem('nexus-theme')),
    };
    await page.keyboard.press('Enter');
    await page.waitForTimeout(400);
    themeStates.push({
      step,
      before,
      after: {
        lab: await page.locator('html').getAttribute('class'),
        stored: await page.evaluate(() => localStorage.getItem('nexus-theme')),
        focus: await activeDescription(page),
      },
    });
  }
  await page.evaluate(() => localStorage.setItem('nexus-theme', 'light'));
  await page.reload({ waitUntil: 'networkidle' });

  await page.goto(`${base}/`, { waitUntil: 'networkidle', timeout: 60000 });
  const quick = await findFocusBy(
    page,
    (item) =>
      item.tag === 'button' && (item.name || '').includes('自动路由') && (item.name || '').includes('电商文案'),
    140,
  );
  let quickRun = { found: Boolean(quick.active), focus: quick.active, tabs: quick.tabs };
  if (quick.active && quick.active.tag === 'button') {
    await page.keyboard.press('Enter');
    await page.getByRole('button', { name: '最终结果', exact: true }).waitFor({ timeout: 120000 });
    await page.waitForTimeout(800);
    const tabs = await page.locator('[role="button"]').allTextContents().catch(() => []);
    const resultButtons = await page.getByRole('button').evaluateAll((nodes) =>
      nodes
        .map((node) => ({
          text: (node.textContent || '').replace(/\s+/g, ' ').trim(),
          pressed: node.getAttribute('aria-pressed'),
        }))
        .filter((node) => ['最终结果', '调度时间线', '各模型原答', '合规报告', '原始 JSON'].some((label) => node.text.startsWith(label))),
    );
    const log = page.locator('[role="log"]').first();
    quickRun = {
      ...quickRun,
      tabs,
      resultButtons,
      traceLogCount: await page.locator('[role="log"]').count(),
      traceLogAriaLabel: (await log.count()) ? await log.getAttribute('aria-label') : null,
      traceLogAriaLive: (await log.count()) ? await log.getAttribute('aria-live') : null,
      traceTextLength: (await log.count()) ? (await log.innerText()).length : 0,
    };

    const traceTab = page.getByRole('button', { name: /^调度时间线\s+\d+$/ });
    await traceTab.focus();
    await page.keyboard.press('Space');
    await page.waitForTimeout(300);
    quickRun.traceTabAfterKeyboard = {
      pressed: await traceTab.getAttribute('aria-pressed'),
      logVisible: await page.locator('[role="log"]').first().isVisible().catch(() => false),
    };
  }

  const chartPage = await context.newPage();
  await chartPage.goto(`${base}/report`, { waitUntil: 'networkidle', timeout: 60000 });
  const chartSummary = await chartPage.evaluate(() => {
    const svgs = Array.from(document.querySelectorAll('svg.recharts-surface'));
    const wrappers = Array.from(document.querySelectorAll('[role="img"][aria-label*="柱状图"]'));
    return {
      count: svgs.length,
      labelled: svgs.filter((svg) => {
        const wrapper = svg.closest('[role="img"]');
        return wrapper?.getAttribute('aria-label') || svg.getAttribute('aria-label') || svg.getAttribute('aria-labelledby');
      }).length,
      wrappers: wrappers.length,
      sampleLabels: wrappers.slice(0, 3).map((wrapper) => wrapper.getAttribute('aria-label')),
      samples: svgs.slice(0, 3).map((svg) => ({
        role: svg.getAttribute('role'),
        ariaLabel: svg.getAttribute('aria-label'),
        wrapperRole: svg.closest('[role="img"]')?.getAttribute('role') || null,
        wrapperLabel: svg.closest('[role="img"]')?.getAttribute('aria-label') || null,
      })),
      hasDataTable: document.querySelectorAll('table').length,
    };
  });

  const logsPage = await context.newPage();
  await logsPage.goto(`${base}/logs`, { waitUntil: 'networkidle', timeout: 60000 });
  await logsPage.waitForTimeout(500);
  const logsRegion = await logsPage.evaluate(() => {
    const region = document.querySelector('[aria-label="调度时间线滚动区域"]');
    return region
      ? {
          exists: true,
          tabIndex: region.getAttribute('tabindex'),
          label: region.getAttribute('aria-label'),
          overflowY: getComputedStyle(region).overflowY,
        }
      : { exists: false };
  });

  const zoom = [];
  for (const width of [720, 360]) {
    await page.setViewportSize({ width, height: 900 });
    await page.goto(`${base}/`, { waitUntil: 'networkidle' });
    await page.waitForTimeout(300);
    zoom.push({
      width,
      page: 'home',
      clientWidth: await page.evaluate(() => document.documentElement.clientWidth),
      scrollWidth: await page.evaluate(() => document.documentElement.scrollWidth),
    });
  }
  await page.setViewportSize({ width: 1440, height: 1000 });

  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.goto(`${base}/`, { waitUntil: 'networkidle' });
  const reducedMotion = await page.evaluate(() => {
    const animated = document.querySelector('.animate-fade-up');
    const button = document.querySelector('button');
    return {
      prefersReducedMotion: window.matchMedia('(prefers-reduced-motion: reduce)').matches,
      animationDuration: animated ? getComputedStyle(animated).animationDuration : null,
      buttonTransitionDuration: button ? getComputedStyle(button).transitionDuration : null,
    };
  });

  await page.emulateMedia({ reducedMotion: 'no-preference' });
  await page.goto(`${base}/`, { waitUntil: 'networkidle' });
  const semantic = {
    skipLink: await page.getByRole('link', { name: '跳到主要内容' }).count(),
    main: await page.getByRole('main').count(),
    nav: await page.getByRole('navigation').count(),
    themeButtons: await page.getByRole('button', { name: /切换主题/ }).count(),
    themeName: await page.getByRole('button', { name: /切换主题/ }).first().getAttribute('aria-label'),
    liveRegions: await page.locator('[aria-live]').evaluateAll((nodes) =>
      nodes.map((node) => ({
        role: node.getAttribute('role'),
        label: node.getAttribute('aria-label'),
        live: node.getAttribute('aria-live'),
      })),
    ),
  };

  const report = {
    generatedAt: new Date().toISOString(),
    base,
    browser: 'Microsoft Edge via playwright-core (Chromium)',
    screenReader: 'NVDA/VoiceOver not installed in this environment; manual keyboard walkthrough plus Chromium accessibility semantics',
    login,
    skipLink: { focused: skip, result: skipResult },
    homeFocusOrder: homeFocus,
    themeToggle: themeStates,
    quickRun,
    charts: chartSummary,
    logsRegion,
    zoom,
    reducedMotion,
    semantic,
  };
  fs.mkdirSync(path.dirname(outFile), { recursive: true });
  fs.writeFileSync(outFile, `${JSON.stringify(report, null, 2)}\n`);
  const runtimeFile = path.resolve(process.cwd(), 'data', 'manual-a11y-report.json');
  fs.mkdirSync(path.dirname(runtimeFile), { recursive: true });
  fs.writeFileSync(runtimeFile, `${JSON.stringify(report, null, 2)}\n`);
  console.log(JSON.stringify({
    login,
    skipLink: report.skipLink,
    themeSteps: themeStates.map((item) => ({ before: item.before.lab, after: item.after.lab, stored: item.after.stored, label: item.after.focus?.name })),
    focusCount: homeFocus.length,
    quickRun,
    charts: chartSummary,
    logsRegion,
    zoom,
    reducedMotion,
    semantic,
  }, null, 2));
  console.log(`[a11y-walkthrough] wrote ${outFile}`);
} finally {
  await browser.close();
}
