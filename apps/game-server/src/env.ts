import { existsSync } from 'node:fs';
import path from 'node:path';
import dotenv from 'dotenv';

export interface ServerEnv {
  nodeEnv: string;
  isProduction: boolean;
  port: number;
  corsOrigins: string[];
  supabaseUrl: string | null;
  supabaseServiceRoleKey: string | null;
  supabasePublicKey: string | null;
  vapidPublicKey: string | null;
  vapidPrivateKey: string | null;
  vapidSubject: string | null;
  enableTestAuth: boolean;
  testAuthSecret: string | null;
}

let dotenvLoaded = false;

export function loadDotenvFiles(): void {
  if (dotenvLoaded) {
    return;
  }
  dotenvLoaded = true;

  const candidates = [
    path.resolve(process.cwd(), '.env.local'),
    path.resolve(process.cwd(), '.env'),
    path.resolve(process.cwd(), '../../.env.local'),
    path.resolve(process.cwd(), '../../.env'),
  ];

  for (const filePath of candidates) {
    if (existsSync(filePath)) {
      dotenv.config({ path: filePath, override: false });
    }
  }
}

function nonEmpty(value: string | undefined): string | null {
  if (!value) {
    return null;
  }
  const trimmed = value.trim();
  return trimmed.length > 0 ? trimmed : null;
}

export function loadEnv(
  source: Record<string, string | undefined> = process.env,
): ServerEnv {
  loadDotenvFiles();

  const nodeEnv = nonEmpty(source.NODE_ENV) ?? 'development';
  const isProduction = nodeEnv === 'production';

  const rawPort = nonEmpty(source.PORT);
  const parsedPort = rawPort ? Number(rawPort) : 4000;
  if (!Number.isInteger(parsedPort) || parsedPort < 1 || parsedPort > 65535) {
    throw new Error(`Invalid PORT environment variable: "${rawPort}"`);
  }

  const rawCors = nonEmpty(source.CORS_ORIGIN) ?? 'http://localhost:3000';
  const corsOrigins = rawCors
    .split(',')
    .map((origin) => origin.trim())
    .filter((origin) => origin.length > 0);

  const supabaseUrl =
    nonEmpty(source.SUPABASE_URL) ?? nonEmpty(source.NEXT_PUBLIC_SUPABASE_URL);
  const supabaseServiceRoleKey = nonEmpty(source.SUPABASE_SERVICE_ROLE_KEY);
  const supabasePublicKey =
    nonEmpty(source.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY) ??
    nonEmpty(source.NEXT_PUBLIC_SUPABASE_ANON_KEY) ??
    nonEmpty(source.SUPABASE_ANON_KEY);

  const vapidPublicKey =
    nonEmpty(source.VAPID_PUBLIC_KEY) ??
    nonEmpty(source.NEXT_PUBLIC_VAPID_PUBLIC_KEY);
  const vapidPrivateKey = nonEmpty(source.VAPID_PRIVATE_KEY);
  const vapidSubject = nonEmpty(source.VAPID_SUBJECT);

  const testAuthSecret = nonEmpty(source.TEST_AUTH_SECRET);
  const rawTestAuthEnabled = nonEmpty(source.ENABLE_TEST_AUTH) === 'true';

  // Non-negotiable security boundary: test auth is unconditionally disabled in production.
  const enableTestAuth = !isProduction && rawTestAuthEnabled && testAuthSecret !== null;

  return {
    nodeEnv,
    isProduction,
    port: parsedPort,
    corsOrigins: corsOrigins.length > 0 ? corsOrigins : ['http://localhost:3000'],
    supabaseUrl,
    supabaseServiceRoleKey,
    supabasePublicKey,
    vapidPublicKey,
    vapidPrivateKey,
    vapidSubject,
    enableTestAuth,
    testAuthSecret: isProduction ? null : testAuthSecret,
  };
}

export function assertProductionEnv(env: ServerEnv): void {
  if (!env.isProduction) {
    return;
  }
  if (!env.supabaseUrl || !env.supabaseServiceRoleKey) {
    throw new Error(
      'Missing required production env vars: SUPABASE_URL (or NEXT_PUBLIC_SUPABASE_URL) and SUPABASE_SERVICE_ROLE_KEY',
    );
  }
}
