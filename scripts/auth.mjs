import path from 'node:path';
import dotenv from 'dotenv';

dotenv.config({ path: path.resolve(process.cwd(), '.env.local'), quiet: true });

export async function loginIfNeeded(page, base) {
  const code = (process.env.DEMO_ACCESS_CODE || '').trim();
  if (!code) return false;

  await page.goto(`${base}/access`, { waitUntil: 'networkidle', timeout: 60000 });
  const input = page.locator('#demo-access-code');
  if ((await input.count()) === 0) return false;

  await input.fill(code);
  await page.getByRole('button', { name: /验证并进入/ }).click();
  await page.waitForURL((url) => !url.pathname.startsWith('/access'), { timeout: 30000 });
  return true;
}
