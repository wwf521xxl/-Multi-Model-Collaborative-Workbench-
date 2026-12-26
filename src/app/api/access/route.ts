import { NextResponse } from 'next/server';
import {
  ACCESS_COOKIE,
  ACCESS_COOKIE_MAX_AGE,
  accessCode,
  accessEnabled,
  accessGateState,
  accessTokenFor,
  requestIsHttps,
} from '@/lib/access';
import { checkRateLimit, clientKeyFromRequest } from '@/lib/rate-limit';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const ACCESS_ATTEMPT_LIMIT = 10;
const ACCESS_ATTEMPT_WINDOW_MS = 60_000;

export async function POST(request: Request): Promise<Response> {
  if (!accessEnabled()) {
    if (accessGateState() === 'misconfigured') {
      return NextResponse.json(
        {
          ok: false,
          error: 'ACCESS_NOT_CONFIGURED',
          message: 'Production access gate is enabled but DEMO_ACCESS_CODE is empty.',
        },
        { status: 503, headers: { 'Cache-Control': 'no-store' } },
      );
    }
    return NextResponse.json({ ok: true, disabled: true }, { headers: { 'Cache-Control': 'no-store' } });
  }

  const clientKey = clientKeyFromRequest(request);
  const rate = checkRateLimit(`access:${clientKey}`, ACCESS_ATTEMPT_LIMIT, ACCESS_ATTEMPT_WINDOW_MS);
  if (!rate.allowed) {
    return NextResponse.json(
      { ok: false, message: `尝试过于频繁，请 ${Math.ceil(rate.retryAfterMs / 1000)} 秒后再试。` },
      {
        status: 429,
        headers: {
          'Cache-Control': 'no-store',
          'Retry-After': String(Math.max(1, Math.ceil(rate.retryAfterMs / 1000))),
        },
      },
    );
  }

  let submitted = '';
  try {
    const body = (await request.json()) as { code?: unknown };
    if (typeof body.code === 'string') submitted = body.code.trim();
  } catch {
    return NextResponse.json(
      { ok: false, message: '请求体不合法。' },
      { status: 400, headers: { 'Cache-Control': 'no-store' } },
    );
  }

  if (!submitted || submitted !== accessCode()) {
    return NextResponse.json(
      { ok: false, message: '演示口令不正确。' },
      { status: 403, headers: { 'Cache-Control': 'no-store' } },
    );
  }

  const response = NextResponse.json({ ok: true }, { headers: { 'Cache-Control': 'no-store' } });
  response.cookies.set(ACCESS_COOKIE, await accessTokenFor(), {
    httpOnly: true,
    sameSite: 'lax',
    secure: requestIsHttps(request),
    path: '/',
    maxAge: ACCESS_COOKIE_MAX_AGE,
  });
  return response;
}
