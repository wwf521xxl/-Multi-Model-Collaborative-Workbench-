import { afterEach, describe, expect, it } from 'vitest';
import { accessCode, accessEnabled, accessTokenFor } from '../access';

afterEach(() => {
  delete process.env.DEMO_ACCESS_CODE;
});

describe('access gate helpers', () => {
  it('is disabled without a code', () => {
    delete process.env.DEMO_ACCESS_CODE;
    expect(accessEnabled()).toBe(false);
    expect(accessCode()).toBe('');
  });

  it('is enabled with a trimmed code', () => {
    process.env.DEMO_ACCESS_CODE = '  NEXUS-0324-TEST  ';
    expect(accessEnabled()).toBe(true);
    expect(accessCode()).toBe('NEXUS-0324-TEST');
  });

  it('produces a deterministic hash that does not contain the plaintext code', async () => {
    const code = 'NEXUS-0324-TEST';
    const first = await accessTokenFor(code);
    const second = await accessTokenFor(code);
    expect(first).toBe(second);
    expect(first).toMatch(/^[a-f0-9]{64}$/);
    expect(first).not.toContain(code);
  });
});
