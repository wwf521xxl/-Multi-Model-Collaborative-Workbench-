export const ACCESS_COOKIE = 'nexus_demo_access';
export const ACCESS_COOKIE_MAX_AGE = 60 * 60 * 12;
const ACCESS_SALT = 'nexus-0324-demo-access-v1';

export function accessCode(): string {
  return (process.env.DEMO_ACCESS_CODE || '').trim();
}

export function accessEnabled(): boolean {
  return accessCode().length > 0;
}

export type AccessGateState = 'disabled' | 'enabled' | 'misconfigured';

export function accessGateState(): AccessGateState {
  if (accessEnabled()) return 'enabled';
  // Local development may run without a code; a production build must never
  // silently expose the workbench just because DEMO_ACCESS_CODE was forgotten.
  return process.env.NODE_ENV === 'production' ? 'misconfigured' : 'disabled';
}

export function requestIsHttps(request: Request): boolean {
  const forwarded = request.headers.get('x-forwarded-proto')?.split(',')[0]?.trim();
  if (forwarded) return forwarded.toLowerCase() === 'https';
  return request.url.startsWith('https://');
}

export async function accessTokenFor(code: string = accessCode()): Promise<string> {
  const data = new TextEncoder().encode(`${ACCESS_SALT}:${code}`);
  const digest = await crypto.subtle.digest('SHA-256', data);
  return Array.from(new Uint8Array(digest))
    .map((byte) => byte.toString(16).padStart(2, '0'))
    .join('');
}
