import { afterEach, describe, expect, it } from 'vitest';
import { NextRequest } from 'next/server';
import { GET } from '../../app/api/health/route';

const originalNodeEnv = process.env.NODE_ENV;
const originalCode = process.env.DEMO_ACCESS_CODE;

afterEach(() => {
  if (originalNodeEnv === undefined) Reflect.deleteProperty(process.env, 'NODE_ENV');
  else Object.assign(process.env, { NODE_ENV: originalNodeEnv });
  if (originalCode === undefined) delete process.env.DEMO_ACCESS_CODE;
  else process.env.DEMO_ACCESS_CODE = originalCode;
});

describe('public health endpoint', () => {
  it('fails closed with 503 when production has no access code', async () => {
    Object.assign(process.env, { NODE_ENV: 'production' });
    delete process.env.DEMO_ACCESS_CODE;
    const response = await GET(new NextRequest('http://localhost/api/health'));
    expect(response.status).toBe(503);
    await expect(response.json()).resolves.toMatchObject({
      status: 'misconfigured',
      accessGate: 'misconfigured',
    });
  });

  it('does not expose judge, engines, circuits, or budget without an access cookie', async () => {
    Object.assign(process.env, { NODE_ENV: 'production' });
    process.env.DEMO_ACCESS_CODE = 'NEXUS-0324-TEST';
    const response = await GET(new NextRequest('http://localhost/api/health'));
    expect(response.status).toBe(200);
    const body = (await response.json()) as Record<string, unknown>;
    expect(body).toMatchObject({ status: 'ok', accessGate: 'enabled' });
    expect(body).not.toHaveProperty('judge');
    expect(body).not.toHaveProperty('engines');
    expect(body).not.toHaveProperty('circuits');
    expect(body).not.toHaveProperty('budget');
  });
});
