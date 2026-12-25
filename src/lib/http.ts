import { NextResponse } from 'next/server';

export function jsonResponse(data: unknown, init: ResponseInit = {}): NextResponse {
  const headers = new Headers(init.headers);
  headers.set('Content-Type', 'application/json; charset=utf-8');
  return NextResponse.json(data, { ...init, headers });
}
