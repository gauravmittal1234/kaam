import { getConfig, type LogLevel } from './config';

/**
 * Structured logger: one JSON object per line.
 *
 * It never writes secrets, message bodies or full email addresses:
 * - keys that look secret, and keys that hold message content, are replaced;
 * - email addresses are masked wherever they appear;
 * - Google tokens and sign-in codes are removed by their shape;
 * - known secret values (from configuration) are scrubbed from every string.
 */

const REDACTED = '[redacted]';
const LEVELS: Record<LogLevel, number> = { debug: 10, info: 20, warn: 30, error: 40 };

const SECRET_KEY =
  /secret|token|password|passwd|authorization|cookie|api[_-]?key|^(code|otp|body|text|html|payload|content|transcript)$/i;
const EMAIL = /([A-Za-z0-9._%+-])[A-Za-z0-9._%+-]*@([A-Za-z0-9.-]+\.[A-Za-z]{2,})/g;
/** Google's own shapes: access tokens, refresh tokens, and the values on its way back to us. */
const GOOGLE_TOKEN = /ya29\.[\w.-]+|1\/\/[\w-]{8,}|4\/0[\w-]{8,}/g;
const CALLBACK_VALUE = /([?&](?:code|state)=)[^&\s"']+/g;
const MAX_DEPTH = 6;

/**
 * The database layer puts every value of a failed query into the error's message, after
 * "params:". Those values can be anything a person typed, so only the statement is kept.
 */
function withoutQueryValues(text: string): string {
  const query = text.indexOf('Failed query:');
  const cut = query === -1 ? -1 : text.indexOf('\nparams:', query);
  return cut === -1 ? text : `${text.slice(0, cut)} [values left out]`;
}

/** Text without query values, known secrets, sign-in values or full email addresses. */
function cleanText(value: string, secrets: string[]): string {
  let out = withoutQueryValues(value);
  for (const secret of secrets) out = out.split(secret).join(REDACTED);
  return out
    .replace(CALLBACK_VALUE, `$1${REDACTED}`)
    .replace(GOOGLE_TOKEN, REDACTED)
    .replace(EMAIL, '$1***@$2');
}

const usableSecrets = (values: string[] = []) => values.filter((value) => value.length >= 6);

export type LogFields = Record<string, unknown>;

export interface Logger {
  debug(msg: string, fields?: LogFields): void;
  info(msg: string, fields?: LogFields): void;
  warn(msg: string, fields?: LogFields): void;
  error(msg: string, fields?: LogFields): void;
  child(bound: LogFields): Logger;
}

export interface LoggerOptions {
  level: LogLevel;
  write?: (line: string) => void;
  /** Exact values that must never appear in output. */
  secretValues?: string[];
  bound?: LogFields;
}

export function createLogger(options: LoggerOptions): Logger {
  const write = options.write ?? ((line: string) => process.stdout.write(`${line}\n`));
  const secrets = usableSecrets(options.secretValues);
  const bound = options.bound ?? {};

  const scrubString = (value: string): string => cleanText(value, secrets);

  const scrub = (value: unknown, depth: number): unknown => {
    if (typeof value === 'string') return scrubString(value);
    if (value === null || typeof value !== 'object') {
      return typeof value === 'bigint' ? value.toString() : value;
    }
    if (depth >= MAX_DEPTH) return '[truncated]';
    if (value instanceof Error) {
      const message = withoutQueryValues(value.message);
      // Cut in the message first, so that the stack keeps its lines.
      const stack = value.stack?.replace(value.message, () => message);
      return {
        name: value.name,
        message: scrubString(message),
        stack: stack ? scrubString(stack) : undefined,
        cause: value.cause instanceof Error ? scrubString(value.cause.message) : undefined,
      };
    }
    if (value instanceof Date) return value.toISOString();
    if (Array.isArray(value)) return value.map((item) => scrub(item, depth + 1));
    const out: LogFields = {};
    for (const [key, inner] of Object.entries(value)) {
      out[key] = SECRET_KEY.test(key) ? REDACTED : scrub(inner, depth + 1);
    }
    return out;
  };

  const log = (level: LogLevel, msg: string, fields?: LogFields): void => {
    if (LEVELS[level] < LEVELS[options.level]) return;
    const entry = {
      time: new Date().toISOString(),
      level,
      msg: scrubString(msg),
      ...(scrub({ ...bound, ...fields }, 0) as LogFields),
    };
    write(JSON.stringify(entry));
  };

  return {
    debug: (msg, fields) => log('debug', msg, fields),
    info: (msg, fields) => log('info', msg, fields),
    warn: (msg, fields) => log('warn', msg, fields),
    error: (msg, fields) => log('error', msg, fields),
    child: (extra) => createLogger({ ...options, write, bound: { ...bound, ...extra } }),
  };
}

/** The configured values that must never be written anywhere. */
function configuredSecrets(): string[] {
  const config = getConfig();
  return [
    config.authSecret,
    config.geminiApiKey,
    config.anthropicApiKey,
    config.hunterApiKey,
    config.notifyWebhook?.secret,
    config.resend?.apiKey,
    config.google?.clientSecret,
    ...config.tokenKeys,
  ].filter((value): value is string => typeof value === 'string');
}

/** What may be kept of an error outside the log, such as with a failed job. */
export function safeErrorText(error: unknown): string {
  return cleanText(
    error instanceof Error ? error.message : String(error),
    usableSecrets(configuredSecrets()),
  );
}

let shared: Logger | undefined;

/** The process-wide logger, configured from the app configuration. */
export function getLogger(): Logger {
  shared ??= createLogger({ level: getConfig().logLevel, secretValues: configuredSecrets() });
  return shared;
}
