import { NextResponse, type NextRequest } from 'next/server';
import { ACCESS_COOKIE, accessGateState, accessTokenFor } from '@/lib/access';

export async function proxy(request: NextRequest) {
  const { pathname, search } = request.nextUrl;
  const gate = accessGateState();
  if (gate === 'disabled') {
    return NextResponse.next();
  }
  if (gate === 'misconfigured') {
    if (pathname.startsWith('/api/')) {
      return NextResponse.json(
        {
          error: 'ACCESS_NOT_CONFIGURED',
          message: 'Production access gate is enabled but DEMO_ACCESS_CODE is empty.',
        },
        { status: 503 },
      );
    }
    const redirectUrl = request.nextUrl.clone();
    redirectUrl.pathname = '/access';
    redirectUrl.search = '';
    return NextResponse.redirect(redirectUrl);
  }

  const cookie = request.cookies.get(ACCESS_COOKIE)?.value;
  if (cookie) {
    const expected = await accessTokenFor();
    if (cookie === expected) {
      return NextResponse.next();
    }
  }

  if (pathname.startsWith('/api/')) {
    return NextResponse.json(
      { error: 'ACCESS_REQUIRED', message: '此接口需要演示口令，请先访问 /access 验证。' },
      { status: 401 },
    );
  }

  const redirectUrl = request.nextUrl.clone();
  redirectUrl.pathname = '/access';
  redirectUrl.search = '';
  redirectUrl.searchParams.set('next', `${pathname}${search}`);
  return NextResponse.redirect(redirectUrl);
}

export const config = {
  matcher: [
    '/((?!_next/static|_next/image|favicon.ico|icon.svg|access|api/access|api/health).*)',
  ],
};
