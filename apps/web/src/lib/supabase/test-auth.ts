export const TEST_AUTH_COOKIE_NAME = 'carte52_test_auth';
export const LEGACY_TEST_AUTH_COOKIE_NAME = 'e2e_test_user';

export interface TestAuthIdentity {
  userId: string;
  username: string;
  token: string;
}

export function isTestAuthEnabled(): boolean {
  if (process.env.NODE_ENV === 'production') {
    return false;
  }
  if (process.env.ENABLE_TEST_AUTH !== 'true') {
    return false;
  }
  const secret = process.env.TEST_AUTH_SECRET?.trim();
  return Boolean(secret && secret.length > 0);
}

function toHex(bytes: ArrayBuffer): string {
  return Array.from(new Uint8Array(bytes))
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
}

function timingSafeEqualHex(a: string, b: string): boolean {
  if (a.length !== b.length) {
    return false;
  }
  let diff = 0;
  for (let i = 0; i < a.length; i++) {
    diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  }
  return diff === 0;
}

async function computeHmacHex(secret: string, message: string): Promise<string> {
  const enc = new TextEncoder();
  const key = await crypto.subtle.importKey(
    'raw',
    enc.encode(secret),
    { name: 'HMAC', hash: 'SHA-256' },
    false,
    ['sign'],
  );
  const sig = await crypto.subtle.sign('HMAC', key, enc.encode(message));
  return toHex(sig);
}

export async function signTestAuthTokenEdge(
  userId: string,
  username: string,
): Promise<string> {
  if (!isTestAuthEnabled()) {
    throw new Error('Test auth is disabled');
  }
  const secret = process.env.TEST_AUTH_SECRET!.trim();
  const cleanUserId = userId.trim();
  const cleanUsername = username.trim();
  if (!cleanUserId || cleanUserId.includes(':')) {
    throw new Error('Invalid userId');
  }
  if (!cleanUsername || cleanUsername.includes(':')) {
    throw new Error('Invalid username');
  }
  const hmacHex = await computeHmacHex(secret, `${cleanUserId}:${cleanUsername}`);
  return `test:${cleanUserId}:${cleanUsername}:${hmacHex}`;
}

export async function verifyTestAuthTokenEdge(
  token: string | undefined | null,
): Promise<TestAuthIdentity | null> {
  if (!token || !isTestAuthEnabled()) {
    return null;
  }

  const secret = process.env.TEST_AUTH_SECRET!.trim();
  const parts = token.split(':');
  if (parts.length !== 4 || parts[0] !== 'test') {
    return null;
  }

  const [, userId, username, hmacHex] = parts;
  if (
    !userId ||
    !username ||
    !hmacHex ||
    !/^[0-9a-f]{64}$/i.test(hmacHex)
  ) {
    return null;
  }

  const expectedHex = await computeHmacHex(secret, `${userId}:${username}`);
  if (!timingSafeEqualHex(hmacHex.toLowerCase(), expectedHex.toLowerCase())) {
    return null;
  }

  return {
    userId,
    username,
    token,
  };
}

export async function getTestAuthFromCookieStore(
  getCookie: (name: string) => string | undefined,
): Promise<TestAuthIdentity | null> {
  if (!isTestAuthEnabled()) {
    return null;
  }
  const raw =
    getCookie(TEST_AUTH_COOKIE_NAME) ?? getCookie(LEGACY_TEST_AUTH_COOKIE_NAME);
  if (!raw) {
    return null;
  }
  return verifyTestAuthTokenEdge(decodeURIComponent(raw));
}
