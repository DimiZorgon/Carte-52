import { createBrowserClient } from '@supabase/ssr';

function firstNonEmpty(...values: Array<string | undefined>): string | undefined {
  for (const value of values) {
    const trimmed = value?.trim();
    if (trimmed && trimmed.length > 0) {
      return trimmed;
    }
  }
  return undefined;
}

export function getSupabasePublicEnv(): { url: string; key: string } | null {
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

export function createClient() {
  const env = getSupabasePublicEnv();
  if (!env) {
    throw new Error(
      'Configuration Supabase manquante (NEXT_PUBLIC_SUPABASE_URL / NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY).',
    );
  }
  return createBrowserClient(env.url, env.key);
}
