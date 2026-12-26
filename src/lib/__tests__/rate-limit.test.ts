import { afterEach, describe, expect, it } from 'vitest';
import { clientKeyFromRequest } from '../rate-limit';

const originalTrustProxy = process.env.TRUST_PROXY;

afterEach(() => {
  if (originalTrustProxy === undefined) delete process.env.TRUST_PROXY;
  else process.env.TRUST_PROXY = originalTrustProxy;
});

describe('client key extraction', () => {
  it('ignores client-supplied forwarding headers unless proxy trust is enabled', () => {
    delete process.env.TRUST_PROXY;
    const request = new Request('http://localhost/api/run', {
      headers: { 'x-forwarded-for': '203.0.113.10, 198.51.100.20', 'x-real-ip': '203.0.113.10' },
    });
    expect(clientKeyFromRequest(request)).toBe('local');
  });

  it('uses the proxy-real-ip or the nearest forwarded address when proxy trust is enabled', () => {
    process.env.TRUST_PROXY = '1';
    const request = new Request('http://localhost/api/run', {
      headers: { 'x-forwarded-for': '203.0.113.10, 198.51.100.20', 'x-real-ip': '203.0.113.10' },
    });
    expect(clientKeyFromRequest(request)).toBe('203.0.113.10');

    const forwardedOnly = new Request('http://localhost/api/run', {
      headers: { 'x-forwarded-for': '203.0.113.10, 198.51.100.20' },
    });
    expect(clientKeyFromRequest(forwardedOnly)).toBe('198.51.100.20');
  });
});
