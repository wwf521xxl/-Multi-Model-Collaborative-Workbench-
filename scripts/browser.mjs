import fs from 'node:fs';
import { chromium } from 'playwright';

const windowsEdge = 'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe';

export function browserExecutablePath() {
  const configured = process.env.EDGE_PATH || process.env.BROWSER_EXECUTABLE_PATH;
  if (configured) return configured;
  if (process.platform === 'win32' && fs.existsSync(windowsEdge)) return windowsEdge;
  return undefined;
}

export async function launchBrowser() {
  const executablePath = browserExecutablePath();
  return chromium.launch({
    headless: true,
    ...(executablePath ? { executablePath } : {}),
    args: ['--no-sandbox', '--disable-gpu'],
  });
}
