import { describe, expect, it } from 'vitest';
import nextConfig from '../../../next.config';

describe('security headers configuration', () => {
  it('adds baseline browser security headers to all routes', async () => {
    const groups = await nextConfig.headers?.();
    expect(groups).toBeDefined();
    const headers = groups?.[0]?.headers || [];
    const keys = headers.map((header) => header.key);
    expect(keys).toContain('X-Content-Type-Options');
    expect(keys).toContain('X-Frame-Options');
    expect(keys).toContain('Referrer-Policy');
    expect(keys).toContain('Permissions-Policy');
    expect(keys).toContain('Cross-Origin-Opener-Policy');
    expect(keys).toContain('Content-Security-Policy');
  });
});
