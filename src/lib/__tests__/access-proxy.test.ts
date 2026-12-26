import { afterEach, describe, expect, it } from 'vitest';
import { NextRequest } from 'next/server';
import { proxy } from '../../proxy';
import { ACCESS_COOKIE, accessTokenFor } from '../access';

const originalNodeEnv = process.env.NODE_ENV;
const originalCode = process.env.DEMO_ACCESS_CODE;

afterEach(() => {
  if (originalNodeEnv === undefined) Reflect.deleteProperty(process.env, 'NODE_ENV');
  else Object.assign(process.env, { NODE_ENV: originalNodeEnv });
  if (originalCode === undefined) delete process.env.DEMO_ACCESS_CODE;
  else process.env.DEMO_ACCESS_CODE = originalCode;
});

describe('production access proxy', () => {
  it('fails closed when production is missing the access code', async () => {
    Object.assign(process.env, { NODE_ENV: 'production' });
    delete process.env.DEMO_ACCESS_CODE;
    const api = await proxy(new NextRequest('http://localhost/api/run'));
    expect(api.status).toBe(503);
    expect(await api.json()).toMatchObject({ error: 'ACCESS_NOT_CONFIGURED' });

    const page = await proxy(new NextRequest('http://localhost/'));
    expect(page.status).toBe(307);
    expect(page.headers.get('location')).toContain('/access');
  });

  it('allows an authenticated request through and rejects an unauthenticated API request', async () => {
    Object.assign(process.env, { NODE_ENV: 'production' });
    process.env.DEMO_ACCESS_CODE = 'NEXUS-0324-TEST';
    const unauthenticated = await proxy(new NextRequest('http://localhost/api/runs'));
    expect(unauthenticated.status).toBe(401);

    const token = await accessTokenFor('NEXUS-0324-TEST');
    const authenticated = await proxy(
      new NextRequest('http://localhost/api/runs', {
        headers: { cookie: `${ACCESS_COOKIE}=${token}` },
      }),
    );
    expect(authenticated.status).toBe(200);
  });
});
