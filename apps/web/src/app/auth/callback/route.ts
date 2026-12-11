import { NextResponse } from 'next/server';
import { createServerSupabaseClient } from '@/lib/supabase/server';
import { sanitizeNextPath } from '@/lib/validation';

function resolveRedirectBaseUrl(request: Request, origin: string): string {
  const configuredAppUrl = process.env.NEXT_PUBLIC_APP_URL?.trim();
  if (configuredAppUrl) {
    try {
      return new URL(configuredAppUrl).origin;
    } catch {
      // Ignore malformed env fallback
    }
  }

  let originHost = '';
  try {
    originHost = new URL(origin).host.toLowerCase();
  } catch {
    return origin;
  }

  const forwardedHost = request.headers
    .get('x-forwarded-host')
    ?.split(',')[0]
    ?.trim();
  const requestHost = request.headers.get('host')?.trim();

  if (
    forwardedHost &&
    (forwardedHost.toLowerCase() === originHost ||
      (requestHost && forwardedHost.toLowerCase() === requestHost.toLowerCase()))
  ) {
    const protoHeader = request.headers
      .get('x-forwarded-proto')
      ?.split(',')[0]
      ?.trim()
      .toLowerCase();
    const isLocal =
      forwardedHost.startsWith('localhost') ||
      forwardedHost.startsWith('127.0.0.1') ||
      forwardedHost.startsWith('[::1]');
    const proto =
      protoHeader === 'http' || protoHeader === 'https'
        ? protoHeader
        : isLocal
          ? 'http'
          : 'https';
    return `${proto}://${forwardedHost}`;
  }

  return origin;
}

export async function GET(request: Request) {
  const { searchParams, origin } = new URL(request.url);
  const code = searchParams.get('code');
  const nextPath = sanitizeNextPath(searchParams.get('next'));
  const baseUrl = resolveRedirectBaseUrl(request, origin);

  if (code) {
    const supabase = await createServerSupabaseClient();
    if (supabase) {
      const { error } = await supabase.auth.exchangeCodeForSession(code);
      if (!error) {
        return NextResponse.redirect(`${baseUrl}${nextPath}`);
      }
    }
  }

  return NextResponse.redirect(`${baseUrl}/auth?error=oauth_callback_failed`);
}
