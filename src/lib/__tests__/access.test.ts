import { afterEach, describe, expect, it } from 'vitest';
import {
  accessCode,
  accessEnabled,
  accessGateState,
  accessTokenFor,
  requestIsHttps,
} from '../access';
import { POST as accessPost } from '../../app/api/access/route';

const originalNodeEnv = process.env.NODE_ENV;
const originalCode = process.env.DEMO_ACCESS_CODE;

afterEach(() => {
  if (originalCode === undefined) delete process.env.DEMO_ACCESS_CODE;
  else process.env.DEMO_ACCESS_CODE = originalCode;
  if (originalNodeEnv === undefined) Reflect.deleteProperty(process.env, 'NODE_ENV');
  else Object.assign(process.env, { NODE_ENV: originalNodeEnv });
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

  it('fails closed in production when the code is missing', () => {
    Object.assign(process.env, { NODE_ENV: 'production' });
    delete process.env.DEMO_ACCESS_CODE;
    expect(accessGateState()).toBe('misconfigured');
  });

  it('remains open without a code in local development/test', () => {
    Object.assign(process.env, { NODE_ENV: 'development' });
    delete process.env.DEMO_ACCESS_CODE;
    expect(accessGateState()).toBe('disabled');
    Object.assign(process.env, { NODE_ENV: 'test' });
  });

  it('marks a production gate as enabled when a code exists', () => {
    Object.assign(process.env, { NODE_ENV: 'production' });
    process.env.DEMO_ACCESS_CODE = 'NEXUS-0324-TEST';
    expect(accessGateState()).toBe('enabled');
  });

  it('detects HTTPS from the request or a trusted proxy header', () => {
    expect(requestIsHttps(new Request('https://localhost/access'))).toBe(true);
    expect(requestIsHttps(new Request('http://localhost/access'))).toBe(false);
    expect(
      requestIsHttps(
        new Request('http://localhost/access', {
          headers: { 'x-forwarded-proto': 'https, http' },
        }),
      ),
    ).toBe(true);
  });

  it('marks the access cookie Secure on an HTTPS request', async () => {
    Object.assign(process.env, { NODE_ENV: 'production' });
    process.env.DEMO_ACCESS_CODE = 'NEXUS-0324-TEST';
    const response = await accessPost(
      new Request('https://localhost/api/access', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ code: 'NEXUS-0324-TEST' }),
      }),
    );
    expect(response.status).toBe(200);
    expect(response.headers.get('set-cookie')).toMatch(/Secure/i);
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
