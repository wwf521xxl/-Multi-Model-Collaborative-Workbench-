export const ACCESS_COOKIE = 'nexus_demo_access';
export const ACCESS_COOKIE_MAX_AGE = 60 * 60 * 12;
const ACCESS_SALT = 'nexus-0324-demo-access-v1';

export function accessCode(): string {
  return (process.env.DEMO_ACCESS_CODE || '').trim();
}

export function accessEnabled(): boolean {
  return accessCode().length > 0;
}

export async function accessTokenFor(code: string = accessCode()): Promise<string> {
  const data = new TextEncoder().encode(`${ACCESS_SALT}:${code}`);
  const digest = await crypto.subtle.digest('SHA-256', data);
  return Array.from(new Uint8Array(digest))
    .map((byte) => byte.toString(16).padStart(2, '0'))
    .join('');
}
