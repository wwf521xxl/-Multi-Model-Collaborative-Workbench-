import { NextResponse, type NextRequest } from 'next/server';
import { ACCESS_COOKIE, accessEnabled, accessTokenFor } from '@/lib/access';

export async function proxy(request: NextRequest) {
  if (!accessEnabled()) {
    return NextResponse.next();
  }

  const cookie = request.cookies.get(ACCESS_COOKIE)?.value;
  if (cookie) {
    const expected = await accessTokenFor();
    if (cookie === expected) {
      return NextResponse.next();
    }
  }

  const { pathname, search } = request.nextUrl;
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
