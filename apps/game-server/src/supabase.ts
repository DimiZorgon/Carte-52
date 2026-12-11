import { createHmac, timingSafeEqual } from 'node:crypto';
import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import { CARD_BACK_IDS, type CardBackId } from '@carte52/shared';
import { loadEnv, type ServerEnv } from './env.js';

export interface UserProfile {
  username: string;
  avatarUrl: string | null;
  cardBack: CardBackId;
}

export interface AuthenticatedUser {
  userId: string;
  profile: UserProfile;
}

export class AuthError extends Error {
  readonly code: string;

  constructor(code: string, message: string) {
    super(message);
    this.name = 'AuthError';
    this.code = code;
  }
}

export function createSupabaseAdminClient(
  env: ServerEnv = loadEnv(),
): SupabaseClient | null {
  if (!env.supabaseUrl || !env.supabaseServiceRoleKey) {
    return null;
  }
  return createClient(env.supabaseUrl, env.supabaseServiceRoleKey, {
    auth: {
      persistSession: false,
      autoRefreshToken: false,
    },
  });
}

function isValidCardBack(value: unknown): value is CardBackId {
  return (
    typeof value === 'string' &&
    (CARD_BACK_IDS as readonly string[]).includes(value)
  );
}

export function signTestAuthToken(
  userId: string,
  username: string,
  secret: string,
): string {
  if (!secret || secret.trim().length === 0) {
    throw new Error('TEST_AUTH_SECRET is required to sign test auth tokens');
  }
  if (!userId || userId.includes(':')) {
    throw new Error('Invalid test userId');
  }
  if (!username || username.includes(':')) {
    throw new Error('Invalid test username');
  }
  const hmacHex = createHmac('sha256', secret)
    .update(`${userId}:${username}`)
    .digest('hex');
  return `test:${userId}:${username}:${hmacHex}`;
}

export function verifyTestAuthToken(
  token: string,
  env: ServerEnv,
): AuthenticatedUser {
  if (env.isProduction) {
    throw new AuthError(
      'TEST_AUTH_DISABLED_IN_PRODUCTION',
      'Test authentication is strictly disabled in production',
    );
  }
  if (!env.enableTestAuth || !env.testAuthSecret) {
    throw new AuthError(
      'TEST_AUTH_DISABLED',
      'Test authentication is not enabled',
    );
  }

  const parts = token.split(':');
  if (parts.length !== 4 || parts[0] !== 'test') {
    throw new AuthError('INVALID_TEST_TOKEN', 'Malformed test auth token');
  }

  const [, userId, username, hmacHex] = parts;
  if (
    !userId ||
    !username ||
    !hmacHex ||
    !/^[0-9a-f]{64}$/i.test(hmacHex)
  ) {
    throw new AuthError('INVALID_TEST_TOKEN', 'Invalid test auth token format');
  }

  const expected = createHmac('sha256', env.testAuthSecret)
    .update(`${userId}:${username}`)
    .digest();
  const actual = Buffer.from(hmacHex, 'hex');

  if (actual.length !== expected.length || !timingSafeEqual(actual, expected)) {
    throw new AuthError(
      'INVALID_TEST_TOKEN_SIGNATURE',
      'Invalid test auth token signature',
    );
  }

  return {
    userId,
    profile: {
      username,
      avatarUrl: null,
      cardBack: 'classic_red',
    },
  };
}

export async function authenticateSocketToken(
  token: unknown,
  deps?: {
    env?: ServerEnv;
    supabaseAdmin?: SupabaseClient | null;
  },
): Promise<AuthenticatedUser> {
  if (typeof token !== 'string' || token.trim().length === 0) {
    throw new AuthError('MISSING_TOKEN', 'Authentication token is required');
  }

  const env = deps?.env ?? loadEnv();

  if (token.startsWith('test:')) {
    return verifyTestAuthToken(token, env);
  }

  const supabaseAdmin =
    deps?.supabaseAdmin !== undefined
      ? deps.supabaseAdmin
      : createSupabaseAdminClient(env);

  if (!supabaseAdmin) {
    throw new AuthError(
      'AUTH_UNAVAILABLE',
      'Supabase authentication client is not configured',
    );
  }

  const { data, error } = await supabaseAdmin.auth.getUser(token);
  if (error || !data?.user) {
    throw new AuthError('INVALID_TOKEN', 'Invalid or expired JWT');
  }

  const user = data.user;
  const { data: profileRow } = await supabaseAdmin
    .from('profiles')
    .select('username, avatar_url, selected_card_back')
    .eq('id', user.id)
    .maybeSingle();

  const fallbackUsername =
    typeof user.user_metadata?.username === 'string' &&
    user.user_metadata.username.trim().length > 0
      ? user.user_metadata.username.trim()
      : typeof user.email === 'string' && user.email.includes('@')
        ? user.email.split('@')[0]!
        : 'Joueur';

  const username =
    typeof profileRow?.username === 'string' &&
    profileRow.username.trim().length > 0
      ? profileRow.username
      : fallbackUsername;

  const avatarUrl =
    typeof profileRow?.avatar_url === 'string'
      ? profileRow.avatar_url
      : typeof user.user_metadata?.avatar_url === 'string'
        ? user.user_metadata.avatar_url
        : null;

  const cardBack = isValidCardBack(profileRow?.selected_card_back)
    ? profileRow.selected_card_back
    : 'classic_red';

  return {
    userId: user.id,
    profile: {
      username,
      avatarUrl,
      cardBack,
    },
  };
}
