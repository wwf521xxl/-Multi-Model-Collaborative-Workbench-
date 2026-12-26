import fs from 'node:fs';
import { execFileSync } from 'node:child_process';

const patterns = [
  { name: 'OpenAI/DeepSeek-style key', regex: /\bsk-[A-Za-z0-9]{20,}\b/g },
  { name: 'GitHub token', regex: /\bgh[pousr]_[A-Za-z0-9]{30,}\b/g },
  { name: 'AWS access key', regex: /\bAKIA[0-9A-Z]{16}\b/g },
  { name: 'private key block', regex: /-----BEGIN (?:RSA|EC|OPENSSH) PRIVATE KEY-----/g },
  { name: 'Slack token', regex: /\bxox[baprs]-[A-Za-z0-9-]{20,}\b/g },
  { name: 'Zhipu-style key', regex: /\b[0-9a-f]{32}\.[A-Za-z0-9]{8,}\b/g },
];

const files = execFileSync('git', ['ls-files', '-z'], { encoding: 'utf8' })
  .split('\0')
  .filter(Boolean);
let findings = 0;

for (const file of files) {
  if (!fs.existsSync(file) || fs.statSync(file).isDirectory()) continue;
  const buffer = fs.readFileSync(file);
  if (buffer.includes(0)) continue;
  const lines = buffer.toString('utf8').split(/\r?\n/);
  for (const pattern of patterns) {
    for (let index = 0; index < lines.length; index += 1) {
      pattern.regex.lastIndex = 0;
      if (!pattern.regex.test(lines[index])) continue;
      findings += 1;
      console.error(`[secret-scan] ${file}:${index + 1} possible ${pattern.name}`);
    }
  }
}

if (findings > 0) {
  console.error(`[secret-scan] ${findings} finding(s); rotate/remove the value before pushing.`);
  process.exit(1);
}
console.log(`[secret-scan] scanned ${files.length} tracked files; no high-confidence secrets found`);
