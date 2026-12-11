import { createServerClient, type CookieOptions } from '@supabase/ssr';
import { cookies } from 'next/headers';
import { NextResponse } from 'next/server';
import { getSupabaseServerEnv } from '@/lib/supabase/server';
import {
  isHoneypotTriggered,
  sanitizeNextPath,
  validateEmail,
  validatePassword,
  validateUsername,
} from '@/lib/validation';

const RATE_LIMIT_WINDOW_MS = 15 * 60 * 1000;
const RATE_LIMIT_MAX_ATTEMPTS = 10;
const MAX_TRACKED_IPS = 2000;

const ipAttemptLog = new Map<string, number[]>();

function getClientIp(request: Request): string {
  const forwarded = request.headers.get('x-forwarded-for')?.split(',')[0]?.trim();
  if (forwarded) {
    return forwarded;
  }
  const realIp = request.headers.get('x-real-ip')?.trim();
  if (realIp) {
    return realIp;
  }
  return 'unknown';
}

function checkRateLimit(ip: string, now: number): { allowed: boolean; retryAfterSec: number } {
  if (ipAttemptLog.size > MAX_TRACKED_IPS) {
    for (const [key, timestamps] of ipAttemptLog.entries()) {
      const recent = timestamps.filter((t) => now - t < RATE_LIMIT_WINDOW_MS);
      if (recent.length === 0) {
        ipAttemptLog.delete(key);
      } else {
        ipAttemptLog.set(key, recent);
      }
    }
  }

  const recent = (ipAttemptLog.get(ip) ?? []).filter(
    (t) => now - t < RATE_LIMIT_WINDOW_MS,
  );

  if (recent.length >= RATE_LIMIT_MAX_ATTEMPTS) {
    const oldest = recent[0]!;
    const retryAfterSec = Math.max(
      1,
      Math.ceil((oldest + RATE_LIMIT_WINDOW_MS - now) / 1000),
    );
    ipAttemptLog.set(ip, recent);
    return { allowed: false, retryAfterSec };
  }

  recent.push(now);
  ipAttemptLog.set(ip, recent);
  return { allowed: true, retryAfterSec: 0 };
}

function getConfiguredAppOrigin(): string {
  const raw = process.env.NEXT_PUBLIC_APP_URL?.trim();
  if (raw) {
    try {
      return new URL(raw).origin;
    } catch {
      // Fallback to default local origin
    }
  }
  return 'http://localhost:3000';
}

interface AuthRequestBody {
  mode?: unknown;
  email?: unknown;
  password?: unknown;
  username?: unknown;
  nextPath?: unknown;
  website?: unknown;
}

export async function POST(request: Request) {
  const now = Date.now();
  const clientIp = getClientIp(request);
  const limit = checkRateLimit(clientIp, now);
  if (!limit.allowed) {
    return NextResponse.json(
      {
        error:
          'Trop de tentatives d’authentification. Veuillez patienter avant de réessayer.',
      },
      {
        status: 429,
        headers: { 'Retry-After': String(limit.retryAfterSec) },
      },
    );
  }

  let body: AuthRequestBody;
  try {
    body = (await request.json()) as AuthRequestBody;
  } catch {
    return NextResponse.json({ error: 'Requête JSON invalide.' }, { status: 400 });
  }

  if (typeof body !== 'object' || body === null) {
    return NextResponse.json({ error: 'Corps de requête invalide.' }, { status: 400 });
  }

  if (isHoneypotTriggered(body.website)) {
    return NextResponse.json({ error: 'Requête rejetée.' }, { status: 400 });
  }

  const mode = body.mode === 'signup' ? 'signup' : body.mode === 'signin' ? 'signin' : null;
  if (!mode) {
    return NextResponse.json({ error: 'Mode d’authentification invalide.' }, { status: 400 });
  }

  const emailRes = validateEmail(body.email);
  if (!emailRes.ok) {
    return NextResponse.json({ error: emailRes.error }, { status: 400 });
  }

  const passwordRes = validatePassword(body.password);
  if (!passwordRes.ok) {
    return NextResponse.json({ error: passwordRes.error }, { status: 400 });
  }

  let validatedUsername: string | null = null;
  if (mode === 'signup') {
    const usernameRes = validateUsername(body.username);
    if (!usernameRes.ok) {
      return NextResponse.json({ error: usernameRes.error }, { status: 400 });
    }
    validatedUsername = usernameRes.value;
  }

  const env = getSupabaseServerEnv();
  if (!env) {
    return NextResponse.json(
      { error: 'Supabase n’est pas configuré dans cet environnement.' },
      { status: 503 },
    );
  }

  const nextPath = sanitizeNextPath(body.nextPath);
  const cookieStore = await cookies();
  const pendingCookies: Array<{
    name: string;
    value: string;
    options: CookieOptions;
  }> = [];

  const supabase = createServerClient(env.url, env.key, {
    cookies: {
      getAll() {
        return cookieStore.getAll();
      },
      setAll(
        cookiesToSet: Array<{
          name: string;
          value: string;
          options: CookieOptions;
        }>,
      ) {
        for (const cookie of cookiesToSet) {
          pendingCookies.push(cookie);
        }
      },
    },
  });

  const attachCookies = (res: NextResponse): NextResponse => {
    for (const { name, value, options } of pendingCookies) {
      res.cookies.set(name, value, options);
    }
    return res;
  };

  if (mode === 'signin') {
    const { error } = await supabase.auth.signInWithPassword({
      email: emailRes.value,
      password: passwordRes.value,
    });

    if (error) {
      return attachCookies(
        NextResponse.json(
          { error: 'Adresse e-mail ou mot de passe incorrect.' },
          { status: 401 },
        ),
      );
    }

    return attachCookies(
      NextResponse.json({
        ok: true,
        nextPath,
      }),
    );
  }

  const appOrigin = getConfiguredAppOrigin();
  const emailRedirectTo = `${appOrigin}/auth/callback?next=${encodeURIComponent(nextPath)}`;

  const { data, error } = await supabase.auth.signUp({
    email: emailRes.value,
    password: passwordRes.value,
    options: {
      data: {
        username: validatedUsername!,
      },
      emailRedirectTo,
    },
  });

  if (error) {
    return attachCookies(
      NextResponse.json(
        { error: error.message || 'Impossible de créer le compte.' },
        { status: 400 },
      ),
    );
  }

  return attachCookies(
    NextResponse.json({
      ok: true,
      hasSession: Boolean(data.session),
      nextPath,
      message: data.session
        ? undefined
        : 'Compte créé ! Vérifiez votre boîte mail pour confirmer votre inscription.',
    }),
  );
}
