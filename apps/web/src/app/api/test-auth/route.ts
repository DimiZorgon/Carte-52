import { NextResponse } from 'next/server';
import {
  isTestAuthEnabled,
  signTestAuthTokenEdge,
  TEST_AUTH_COOKIE_NAME,
} from '@/lib/supabase/test-auth';

export async function POST(request: Request) {
  if (!isTestAuthEnabled()) {
    return NextResponse.json({ error: 'Not found' }, { status: 404 });
  }

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: 'Invalid JSON' }, { status: 400 });
  }

  if (
    typeof body !== 'object' ||
    body === null ||
    typeof (body as { userId?: unknown }).userId !== 'string' ||
    typeof (body as { username?: unknown }).username !== 'string'
  ) {
    return NextResponse.json(
      { error: 'userId and username are required' },
      { status: 400 },
    );
  }

  const userId = (body as { userId: string }).userId.trim();
  const username = (body as { username: string }).username.trim();

  if (
    !userId ||
    userId.length > 64 ||
    !username ||
    username.length > 24 ||
    userId.includes(':') ||
    username.includes(':')
  ) {
    return NextResponse.json(
      { error: 'Invalid userId or username' },
      { status: 400 },
    );
  }

  const token = await signTestAuthTokenEdge(userId, username);
  const response = NextResponse.json({ ok: true, userId, username, token });
  response.cookies.set(TEST_AUTH_COOKIE_NAME, token, {
    httpOnly: true,
    sameSite: 'lax',
    path: '/',
    maxAge: 60 * 60 * 6,
  });
  return response;
}

export async function DELETE() {
  if (!isTestAuthEnabled()) {
    return NextResponse.json({ error: 'Not found' }, { status: 404 });
  }
  const response = NextResponse.json({ ok: true });
  response.cookies.delete(TEST_AUTH_COOKIE_NAME);
  return response;
}
