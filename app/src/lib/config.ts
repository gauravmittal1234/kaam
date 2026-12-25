import { existsSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { z } from 'zod';

/**
 * Typed application configuration.
 *
 * Values come from, in rising order of precedence: the repository root `.env`,
 * `app/.env.local`, then the real process environment. Nothing here ever prints
 * a value: validation errors name the variable only.
 */

export class ConfigError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'ConfigError';
  }
}

const DEV_AUTH_SECRET = 'development-only-secret-do-not-use-in-production';

const optionalString = z.string().trim().min(1).optional();

const schema = z.object({
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
  APP_NAME: z.string().trim().min(1).max(40).default('Kaam'),
  APP_URL: z.url().default('http://localhost:3100'),
  DATABASE_URL: z.string().trim().min(1).default('postgres://localhost/kaam_dev'),
  TEST_DATABASE_URL: z.string().trim().min(1).default('postgres://localhost/kaam_test'),
  AUTH_SECRET: z.string().min(32).optional(),
  GEMINI_API_KEY: optionalString,
  // Only adapters that exist are accepted. Later phases widen these lists.
  LLM_ADAPTER: z.enum(['fake']).default('fake'),
  JOB_FEED_ADAPTER: z.enum(['fake']).default('fake'),
  MAIL_ADAPTER: z.enum(['fake']).default('fake'),
  EMAIL_FINDER_ADAPTER: z.enum(['fake']).default('fake'),
  PAYMENTS_ADAPTER: z.enum(['fake']).default('fake'),
  STORAGE_ADAPTER: z.enum(['local']).default('local'),
  NOTIFY_ADAPTER: z.enum(['dev']).default('dev'),
  STORAGE_DIR: z.string().trim().min(1).default('./storage'),
  LOG_LEVEL: z.enum(['debug', 'info', 'warn', 'error']).optional(),
});

export type AppEnv = 'development' | 'test' | 'production';
export type LogLevel = 'debug' | 'info' | 'warn' | 'error';

export interface Config {
  env: AppEnv;
  isProduction: boolean;
  /** Development-only pages such as /dev/mailbox. Never on in production. */
  devToolsEnabled: boolean;
  appName: string;
  appUrl: string;
  databaseUrl: string;
  authSecret: string;
  geminiApiKey: string | undefined;
  adapters: {
    llm: 'fake';
    jobFeed: 'fake';
    mail: 'fake';
    emailFinder: 'fake';
    payments: 'fake';
    storage: 'local';
    notify: 'dev';
  };
  /** Absolute path of the local storage folder. */
  storageDir: string;
  logLevel: LogLevel;
}

export function parseEnvFile(contents: string): Record<string, string> {
  const out: Record<string, string> = {};
  for (const rawLine of contents.split(/\r?\n/)) {
    const line = rawLine.trim();
    if (!line || line.startsWith('#')) continue;
    const match = /^(?:export\s+)?([A-Za-z_][A-Za-z0-9_]*)\s*=\s*(.*)$/.exec(line);
    if (!match) continue;
    const key = match[1] as string;
    let value = (match[2] ?? '').trim();
    const quoted = /^(['"])(.*)\1$/.exec(value);
    if (quoted) value = quoted[2] ?? '';
    out[key] = value;
  }
  return out;
}

export interface LoadConfigOptions {
  env?: Record<string, string | undefined>;
  /** Files to read, lowest precedence first. Missing files are skipped. */
  envFiles?: string[];
  cwd?: string;
}

export function defaultEnvFiles(cwd: string = process.cwd()): string[] {
  return [path.resolve(cwd, '..', '.env'), path.resolve(cwd, '.env.local')];
}

export function loadConfig(options: LoadConfigOptions = {}): Config {
  const cwd = options.cwd ?? process.cwd();
  const env = options.env ?? process.env;
  const files = options.envFiles ?? defaultEnvFiles(cwd);

  const merged: Record<string, string | undefined> = {};
  for (const file of files) {
    if (!existsSync(file)) continue;
    Object.assign(merged, parseEnvFile(readFileSync(file, 'utf8')));
  }
  for (const [key, value] of Object.entries(env)) {
    if (value !== undefined) merged[key] = value;
  }
  // An empty value means "not set".
  const cleaned = Object.fromEntries(
    Object.entries(merged).filter(([, value]) => value !== undefined && value.trim() !== ''),
  );

  const parsed = schema.safeParse(cleaned);
  if (!parsed.success) {
    const names = [...new Set(parsed.error.issues.map((issue) => String(issue.path[0])))];
    throw new ConfigError(`Invalid configuration for: ${names.join(', ')}. See app/.env.example.`);
  }
  const values = parsed.data;
  const isProduction = values.NODE_ENV === 'production';
  if (isProduction && !values.AUTH_SECRET) {
    throw new ConfigError('AUTH_SECRET is required in production (at least 32 characters).');
  }

  return {
    env: values.NODE_ENV,
    isProduction,
    devToolsEnabled: !isProduction,
    appName: values.APP_NAME,
    appUrl: values.APP_URL.replace(/\/$/, ''),
    databaseUrl: values.NODE_ENV === 'test' ? values.TEST_DATABASE_URL : values.DATABASE_URL,
    authSecret: values.AUTH_SECRET ?? DEV_AUTH_SECRET,
    geminiApiKey: values.GEMINI_API_KEY,
    adapters: {
      llm: values.LLM_ADAPTER,
      jobFeed: values.JOB_FEED_ADAPTER,
      mail: values.MAIL_ADAPTER,
      emailFinder: values.EMAIL_FINDER_ADAPTER,
      payments: values.PAYMENTS_ADAPTER,
      storage: values.STORAGE_ADAPTER,
      notify: values.NOTIFY_ADAPTER,
    },
    storageDir: path.resolve(cwd, values.STORAGE_DIR),
    logLevel: values.LOG_LEVEL ?? (values.NODE_ENV === 'test' ? 'error' : 'info'),
  };
}

let cached: Config | undefined;

/** The process-wide configuration, loaded and validated on first use. */
export function getConfig(): Config {
  cached ??= loadConfig();
  return cached;
}

/** Test hook: forget the cached configuration. */
export function resetConfig(): void {
  cached = undefined;
}
