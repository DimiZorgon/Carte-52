import { createServerClient, type CookieOptions } from '@supabase/ssr';
import { cookies } from 'next/headers';
import {
  getTestAuthFromCookieStore,
  type TestAuthIdentity,
} from './test-auth';

function firstNonEmpty(...values: Array<string | undefined>): string | undefined {
  for (const value of values) {
    const trimmed = value?.trim();
    if (trimmed && trimmed.length > 0) {
      return trimmed;
    }
  }
  return undefined;
}

export function getSupabaseServerEnv(): { url: string; key: string } | null {
  const url = firstNonEmpty(process.env.NEXT_PUBLIC_SUPABASE_URL);
  const key = firstNonEmpty(
    process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY,
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY,
  );

  if (!url || !key) {
    return null;
  }

  return { url, key };
}

export async function createServerSupabaseClient() {
  const env = getSupabaseServerEnv();
  if (!env) {
    return null;
  }

  const cookieStore = await cookies();

  return createServerClient(env.url, env.key, {
    cookies: {
      getAll() {
        return cookieStore.getAll();
      },
      setAll(
        cookiesToSet: Array<{ name: string; value: string; options: CookieOptions }>,
      ) {
        try {
          for (const { name, value, options } of cookiesToSet) {
            cookieStore.set(name, value, options);
          }
        } catch {
          // Called from a Server Component; middleware handles cookie refresh.
        }
      },
    },
  });
}

export interface ResolvedSession {
  userId: string;
  username: string;
  email: string | null;
  socketToken: string;
  isTestAuth: boolean;
}

export async function resolveServerSession(): Promise<ResolvedSession | null> {
  const cookieStore = await cookies();
  const testAuth: TestAuthIdentity | null = await getTestAuthFromCookieStore(
    (name) => cookieStore.get(name)?.value,
  );
  if (testAuth) {
    return {
      userId: testAuth.userId,
      username: testAuth.username,
      email: null,
      socketToken: testAuth.token,
      isTestAuth: true,
    };
  }

  const supabase = await createServerSupabaseClient();
  if (!supabase) {
    return null;
  }

  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) {
    return null;
  }

  const {
    data: { session },
  } = await supabase.auth.getSession();

  if (!session?.access_token) {
    return null;
  }

  const fallbackName =
    typeof user.user_metadata?.username === 'string' &&
    user.user_metadata.username.trim().length > 0
      ? user.user_metadata.username.trim()
      : typeof user.email === 'string' && user.email.includes('@')
        ? user.email.split('@')[0]!
        : 'Joueur';

  return {
    userId: user.id,
    username: fallbackName,
    email: user.email ?? null,
    socketToken: session.access_token,
    isTestAuth: false,
  };
}
