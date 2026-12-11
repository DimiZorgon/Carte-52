import { createServerClient, type CookieOptions } from '@supabase/ssr';
import { NextResponse, type NextRequest } from 'next/server';
import { getTestAuthFromCookieStore } from '@/lib/supabase/test-auth';

const NOINDEX_PREFIXES = ['/room', '/profile', '/friends', '/auth'];
const PROTECTED_PREFIXES = ['/room', '/profile', '/friends'];
const LOCAL_HOSTS = new Set(['localhost', '127.0.0.1', '::1', '[::1]']);

function matchesPrefix(pathname: string, prefixes: string[]): boolean {
  return prefixes.some(
    (prefix) => pathname === prefix || pathname.startsWith(`${prefix}/`),
  );
}

function parseHostInfo(request: NextRequest): {
  host: string | null;
  hostname: string;
  isLocalHost: boolean;
} {
  const rawHost =
    request.headers.get('host')?.trim() || request.nextUrl.host?.trim() || '';
  if (!rawHost) {
    return { host: null, hostname: '', isLocalHost: true };
  }
  try {
    const parsed = new URL(`http://${rawHost}`);
    if (parsed.username || parsed.password || parsed.pathname !== '/') {
      return { host: null, hostname: '', isLocalHost: true };
    }
    const hostname = parsed.hostname.toLowerCase();
    return {
      host: parsed.host,
      hostname,
      isLocalHost: LOCAL_HOSTS.has(hostname),
    };
  } catch {
    return { host: null, hostname: '', isLocalHost: true };
  }
}

function resolveHttpsOrigin(validatedHost: string | null): string | null {
  const configured = process.env.NEXT_PUBLIC_APP_URL?.trim();
  if (configured) {
    try {
      const parsed = new URL(configured);
      if (!LOCAL_HOSTS.has(parsed.hostname.toLowerCase())) {
        return `https://${parsed.host}`;
      }
    } catch {
      // Fallback to validated host header
    }
  }
  if (validatedHost) {
    return `https://${validatedHost}`;
  }
  return null;
}

function applySecurityAndRobotsHeaders(
  response: NextResponse,
  pathname: string,
  isLocalHost: boolean,
): NextResponse {
  if (process.env.NODE_ENV === 'production' && !isLocalHost) {
    response.headers.set(
      'Strict-Transport-Security',
      'max-age=31536000; includeSubDomains',
    );
  }
  response.headers.set('X-Content-Type-Options', 'nosniff');
  response.headers.set('X-Frame-Options', 'DENY');
  response.headers.set('Referrer-Policy', 'strict-origin-when-cross-origin');
  response.headers.set(
    'Permissions-Policy',
    'camera=(), microphone=(), geolocation=()',
  );

  if (matchesPrefix(pathname, NOINDEX_PREFIXES)) {
    response.headers.set('X-Robots-Tag', 'noindex, nofollow');
  }
  return response;
}

function firstNonEmpty(...values: Array<string | undefined>): string | undefined {
  for (const value of values) {
    const trimmed = value?.trim();
    if (trimmed && trimmed.length > 0) {
      return trimmed;
    }
  }
  return undefined;
}

export async function middleware(request: NextRequest) {
  const { pathname, search } = request.nextUrl;
  const { host: validatedHost, isLocalHost } = parseHostInfo(request);

  if (process.env.NODE_ENV === 'production' && !isLocalHost) {
    const forwardedProto = request.headers
      .get('x-forwarded-proto')
      ?.split(',')[0]
      ?.trim()
      .toLowerCase();

    if (forwardedProto === 'http') {
      const httpsOrigin = resolveHttpsOrigin(validatedHost);
      if (httpsOrigin) {
        const redirectTarget = `${httpsOrigin}${pathname}${search}`;
        const httpsRedirect = NextResponse.redirect(redirectTarget, 308);
        return applySecurityAndRobotsHeaders(httpsRedirect, pathname, isLocalHost);
      }
    }
  }

  let response = NextResponse.next({
    request: {
      headers: request.headers,
    },
  });

  const supabaseUrl = firstNonEmpty(process.env.NEXT_PUBLIC_SUPABASE_URL);
  const supabaseKey = firstNonEmpty(
    process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY,
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY,
  );

  let isAuthenticated = false;

  // Non-production E2E test-auth cookie check
  const testIdentity = await getTestAuthFromCookieStore(
    (name) => request.cookies.get(name)?.value,
  );
  if (testIdentity) {
    isAuthenticated = true;
  }

  if (supabaseUrl && supabaseKey) {
    const supabase = createServerClient(supabaseUrl, supabaseKey, {
      cookies: {
        getAll() {
          return request.cookies.getAll();
        },
        setAll(
          cookiesToSet: Array<{
            name: string;
            value: string;
            options: CookieOptions;
          }>,
        ) {
          for (const { name, value } of cookiesToSet) {
            request.cookies.set(name, value);
          }
          response = NextResponse.next({
            request: {
              headers: request.headers,
            },
          });
          for (const { name, value, options } of cookiesToSet) {
            response.cookies.set(name, value, options);
          }
        },
      },
    });

    const {
      data: { user },
    } = await supabase.auth.getUser();

    if (user) {
      isAuthenticated = true;
    }
  }

  if (matchesPrefix(pathname, PROTECTED_PREFIXES) && !isAuthenticated) {
    const authUrl = request.nextUrl.clone();
    authUrl.pathname = '/auth';
    authUrl.search = `?next=${encodeURIComponent(`${pathname}${search}`)}`;
    const redirectResponse = NextResponse.redirect(authUrl);
    return applySecurityAndRobotsHeaders(
      redirectResponse,
      pathname,
      isLocalHost,
    );
  }

  return applySecurityAndRobotsHeaders(response, pathname, isLocalHost);
}

export const config = {
  matcher: [
    '/((?!_next/static|_next/image|favicon\\.ico|og-carte52\\.png|icons/|sounds/|sw\\.js|swe-worker-.*|.*\\.(?:png|webp|avif|svg|ico|mp3)$).*)',
  ],
};
