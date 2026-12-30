import { hkdfSync } from 'node:crypto';
import { existsSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { z } from 'zod';
import { isOptionalBoard, JOB_BOARD_IDS, needsPermission, type JobBoard } from './job-boards';
import { OWN_AI_RULES, type OwnAiRule } from './own-ai-rule';

/**
 * Typed application configuration.
 *
 * Values come from, in rising order of precedence: the repository root `.env`,
 * `app/.env.local`, then the real process environment. With ENV_FILES=off in the process
 * environment, as tests set it, neither file is read. Nothing here ever prints a value:
 * validation errors name the variable only.
 */

export class ConfigError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'ConfigError';
  }
}

const DEV_AUTH_SECRET = 'development-only-secret-do-not-use-in-production';

const optionalString = z.string().trim().min(1).optional();
/** "everyone", or email addresses separated by commas. Never echoes a bad entry. */
const invitedEmails = z
  .string()
  .transform((value) => value.split(',').map((part) => part.trim().toLowerCase()))
  .transform((parts) => parts.filter((part) => part !== ''))
  .refine(
    (parts) =>
      (parts.length === 1 && parts[0] === 'everyone') ||
      (parts.length > 0 && parts.every((part) => z.email().safeParse(part).success)),
  )
  .optional();
/** Null: no list, so everyone. */
const onlyThese = (parts: string[] | undefined): ReadonlySet<string> | null =>
  !parts || parts[0] === 'everyone' ? null : new Set(parts);
const LOOPBACK_HOSTS = new Set(['localhost', '127.0.0.1', '[::1]']);

/** 32 random bytes in base64, as `openssl rand -base64 32` prints them. */
const tokenKey = z
  .string()
  .trim()
  .regex(/^[A-Za-z0-9+/]{43}=$/)
  .optional();

/** A stand-in for Google: plain http on this machine, with no path and no user part. */
const loopbackBase = z
  .url({ protocol: /^http$/ })
  .refine((value) => {
    const url = new URL(value);
    return (
      LOOPBACK_HOSTS.has(url.hostname) &&
      url.username === '' &&
      url.password === '' &&
      url.pathname === '/' &&
      url.search === '' &&
      url.hash === ''
    );
  })
  .optional();

const schema = z.object({
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
  APP_NAME: z.string().trim().min(1).max(40).default('Rolish'),
  APP_URL: z.url().default('http://localhost:3100'),
  DATABASE_URL: z.string().trim().min(1).default('postgres://localhost/kaam_dev'),
  // Connections each process may open. The web server and the worker each have their own set.
  DATABASE_POOL_SIZE: z.coerce.number().int().min(2).max(50).default(10),
  TEST_DATABASE_URL: z.string().trim().min(1).default('postgres://localhost/kaam_test'),
  AUTH_SECRET: z.string().min(32).optional(),
  // Who may use Rolish: "everyone", or a list of addresses while it is private.
  INVITED_EMAILS: invitedEmails,
  GEMINI_API_KEY: optionalString,
  ANTHROPIC_API_KEY: optionalString,
  // Only adapters that exist are accepted. Later phases widen these lists.
  GEMINI_MODEL_FAST: z.string().trim().min(1).max(100).default('gemini-helium'),
  GEMINI_MODEL_QUALITY: z.string().trim().min(1).max(100).default('gemini-4-carbon'),
  GEMINI_TIMEOUT_MS: z.coerce.number().int().min(1000).max(600_000).default(120_000),
  ANTHROPIC_MODEL_FAST: z.string().trim().min(1).max(100).default('claude-haiku-5-5'),
  ANTHROPIC_MODEL_QUALITY: z.string().trim().min(1).max(100).default('claude-sonnet-5-6'),
  ANTHROPIC_TIMEOUT_MS: z.coerce.number().int().min(1000).max(600_000).default(180_000),
  // US dollars Claude may cost in one day, for everybody together. Then it stops until midnight.
  AI_DOLLARS_PER_DAY: z.coerce.number().min(0).max(1000).default(5),
  // A JSON file of canned answers for the fake AI, keyed by task. Never in production.
  FAKE_LLM_FIXTURES: optionalString,
  // "off" is a port that refuses every call; the feature using it must say so on screen.
  // Unset means the fake (or dev) adapter outside production, and "off" in production.
  LLM_ADAPTER: z.enum(['fake', 'claude', 'gemini', 'off']).optional(),
  // "live" reads the public Greenhouse, Lever and Ashby job boards. No key is needed.
  JOB_FEED_ADAPTER: z.enum(['fake', 'live', 'off']).optional(),
  // "live" reads a company's own public web pages over https. No key is needed.
  WEB_RESEARCH_ADAPTER: z.enum(['fake', 'live', 'off']).optional(),
  // "claude" searches the web through Anthropic, with ANTHROPIC_API_KEY. Unset: follows LLM_ADAPTER.
  WEB_SEARCH_ADAPTER: z.enum(['fake', 'claude', 'off']).optional(),
  // Companies researched on the web in 24 hours, for everybody together. Each costs about $0.25.
  PREP_RESEARCH_PER_DAY: z.coerce.number().int().min(0).max(1000).default(10),
  // A JSON file of pages keyed by address for the fake web reader. Never in production.
  FAKE_WEB_FIXTURES: optionalString,
  // "dev" keeps candidates' mail in the database instead of sending it (the default outside
  // production). "gmail" sends from the candidate's own Gmail, once they have connected it.
  MAIL_ADAPTER: z.enum(['dev', 'gmail', 'fake', 'off']).optional(),
  // The Google Cloud web client candidates connect their Gmail through. Both or neither.
  GOOGLE_CLIENT_ID: optionalString,
  GOOGLE_CLIENT_SECRET: optionalString,
  // Who may connect Gmail: the addresses they sign in with, or "everyone". Until Google has
  // approved the app it turns away all but its listed testers, so the rest are not offered it.
  GMAIL_TESTERS: invitedEmails,
  // Google tokens are kept encrypted with this. The earlier key is only needed while changing keys.
  TOKEN_ENCRYPTION_KEY: tokenKey,
  TOKEN_ENCRYPTION_KEY_PREVIOUS: tokenKey,
  // Tests only: a stand-in for Google on this machine. Never in production.
  GOOGLE_TEST_BASE_URL: loopbackBase,
  // How often the worker looks for follow-ups that have fallen due and for new replies.
  OUTREACH_TICK_SECONDS: z.coerce.number().int().min(1).max(3600).default(300),
  // "hunter" finds the people a pitch can go to, with HUNTER_API_KEY. Each search costs credits.
  EMAIL_FINDER_ADAPTER: z.enum(['fake', 'hunter', 'off']).optional(),
  HUNTER_API_KEY: optionalString,
  // Credits the finder may use in one month (in India), for everybody together. 50: the free plan.
  EMAIL_FINDER_CREDITS_PER_MONTH: z.coerce.number().int().min(0).max(100_000).default(50),
  PAYMENTS_ADAPTER: z.enum(['fake', 'razorpay', 'off']).optional(),
  // Test keys start with rzp_test_ and move no money. Any other key is refused unless
  // PAYMENTS_LIVE=yes says that real money is meant.
  RAZORPAY_KEY_ID: optionalString,
  RAZORPAY_KEY_SECRET: optionalString,
  // The secret given to Razorpay with our notice address, /api/payments/razorpay/notice.
  RAZORPAY_WEBHOOK_SECRET: optionalString,
  PAYMENTS_LIVE: optionalString,
  // Money to insiders. It has its own yes: taking money does not allow sending any.
  PAYOUTS_ADAPTER: z.enum(['fake', 'off']).optional(),
  PAYOUTS_LIVE: optionalString,
  // The first day (in India, as 2027-02-01) of plans and passes: /plans and /hiring/plans.
  // Unset, there are none: no page, no link and no monthly limit. Who joined before this day
  // keeps what they had, so once plans are open it must not be moved later.
  PLANS_OPEN_FROM: z.iso.date().optional(),
  // Does a pitch written by the person's own AI use up one of theirs, once plans are open?
  // "without_pass": only for people without a pass.
  OWN_AI_PITCHES_COUNT: z.enum(OWN_AI_RULES).default('without_pass'),
  FOUNDING_OFFER: z.enum(['yes', 'no']).optional(),
  ROLISH_PANEL_LINKEDIN: z.enum(['yes', 'no']).optional(),
  STORAGE_ADAPTER: z.enum(['local']).default('local'),
  NOTIFY_ADAPTER: z.enum(['dev', 'webhook', 'resend']).optional(),
  // Where NOTIFY_ADAPTER=webhook posts notices, and the secret it presents.
  NOTIFY_WEBHOOK_URL: z.url({ protocol: /^https?$/ }).optional(),
  NOTIFY_WEBHOOK_SECRET: z.string().min(16).optional(),
  // NOTIFY_ADAPTER=resend: the API key, and the sender as `Rolish <hello@mail.example.com>`.
  RESEND_API_KEY: optionalString,
  NOTIFY_FROM: z
    .string()
    .trim()
    .max(320)
    .regex(/^(?:[^<>"\r\n]+ <[^\s<>@]+@[^\s<>@]+\.[^\s<>@]+>|[^\s<>@]+@[^\s<>@]+\.[^\s<>@]+)$/)
    .optional(),
  // The Grievance Officer shown in Groups (IT Rules). Set both before public sign-up opens.
  GRIEVANCE_OFFICER_NAME: z.string().trim().min(1).max(120).optional(),
  GRIEVANCE_OFFICER_EMAIL: z.email().max(320).optional(),
  // Connect-your-AI. "0" is the kill switch: /mcp and its sign-in answer "switched off".
  MCP_ENABLED: z.enum(['0', '1']).default('1'),
  // Tool calls one person's assistants may make, together, in a minute and in 24 hours.
  MCP_CALLS_PER_MINUTE: z.coerce.number().int().min(1).max(10_000).default(60),
  MCP_CALLS_PER_DAY: z.coerce.number().int().min(1).max(1_000_000).default(1000),
  // "1" lets assistants read the text of replies that came from a real Gmail mailbox.
  // Off until a lawyer has read Google's rules on passing Gmail text to other AI tools.
  MCP_SHARE_GMAIL_TEXT: z.enum(['0', '1']).default('0'),
  // "1" lets people allow Rolish to read job sites' emails in their Gmail. Off until the privacy
  // notice says so and Google has approved it: see "Job emails" in docs/PENDING.md.
  ALERT_MAIL_ENABLED: z.enum(['0', '1']).default('0'),
  // The public website's address: the only other site whose pages may post to the waitlist.
  SITE_URL: z.url({ protocol: /^https?$/ }).optional(),
  // Who runs Rolish, and where people write about their data. Shown in the waitlist notice.
  COMPANY_LEGAL_NAME: z.string().trim().min(2).max(200).optional(),
  PRIVACY_CONTACT_EMAIL: z.email().max(320).optional(),
  // "1" opens /preview: open roles for people with no account. Off, it is a page that does not exist.
  PREVIEW_ENABLED: z.enum(['0', '1']).default('0'),
  // "1" opens /check: "Is this job real?", for people with no account. Off, it does not exist.
  CHECK_ENABLED: z.enum(['0', '1']).default('0'),
  // "1" opens /open-jobs: pages about open jobs, for search engines and anyone. They are drawn at
  // SITE_URL, which the web server passes through. Off, they do not exist.
  JOB_PAGES_ENABLED: z.enum(['0', '1']).default('0'),
  // Kinds of job source to read besides Greenhouse, Lever and Ashby, with commas between them:
  // "successfactors,oracle". Empty: none.
  JOB_SOURCES: z
    .string()
    .default('')
    .transform((value) => value.split(',').flatMap((name) => name.trim().toLowerCase() || []))
    .pipe(z.array(z.enum(JOB_BOARD_IDS).refine((board) => !needsPermission(board)))),
  // How often every job board is read.
  JOB_SYNC_HOURS: z.coerce.number().int().min(1).max(24).default(6),
  // The folder the built website stands in. Its header and footer are used on those pages.
  SITE_DIR: optionalString,
  // "1" opens /invite, where anyone may leave an email address to be asked in later. It lets nobody
  // in: INVITED_EMAILS alone does. The website reads the same setting when it is built.
  INVITE_REQUESTS_ENABLED: z.enum(['0', '1']).default('0'),
  // "1" lets a visitor to /preview add a resume, which is compared and forgotten. Needs
  // PREVIEW_ENABLED=1. Off until the founder has approved a privacy page that says so.
  PREVIEW_RESUME_ENABLED: z.enum(['0', '1']).default('0'),
  // The interview recorder's page in the Chrome Web Store. Unset, nothing leads to interview notes
  // except for people who already have some.
  RECORDER_STORE_URL: z.url({ protocol: /^https$/ }).optional(),
  // "1" turns on development-only pages such as /dev/mailbox. Refused in production.
  DEV_TOOLS: z.enum(['0', '1']).default('0'),
  STORAGE_DIR: z.string().trim().min(1).default('./storage'),
  LOG_LEVEL: z.enum(['debug', 'info', 'warn', 'error']).optional(),
  // How many proxies of ours sit in front of the app and append to X-Forwarded-For.
  TRUSTED_PROXY_HOPS: z
    .string()
    .regex(/^\d{1,2}$/)
    .transform(Number)
    .pipe(z.number().int().min(0).max(10))
    .optional(),
});

/** Every setting this app reads. */
export const CONFIG_NAMES = Object.keys(schema.shape);

export type AppEnv = 'development' | 'test' | 'production';
export type LogLevel = 'debug' | 'info' | 'warn' | 'error';

export interface GoogleConfig {
  clientId: string;
  clientSecret: string;
  /** Where Google sends the candidate back to. It must be listed in the Google Cloud client. */
  redirectUri: string;
  endpoints: { authorize: string; token: string; revoke: string; gmail: string };
}

export interface Config {
  env: AppEnv;
  isProduction: boolean;
  /** Development-only pages such as /dev/mailbox: on only with DEV_TOOLS=1, never in production. */
  devToolsEnabled: boolean;
  /** /preview, for people with no account: on only with PREVIEW_ENABLED=1. */
  isPreviewOn: boolean;
  /** /check, for people with no account: on only with CHECK_ENABLED=1. */
  isCheckOn: boolean;
  /** /open-jobs on the website: on only with JOB_PAGES_ENABLED=1. */
  areJobPagesOn: boolean;
  /** The kinds of job board that are read: the three every server reads, and JOB_SOURCES. */
  jobSources: JobBoard[];
  /** Hours between two rounds of reading every job board. */
  jobSyncHours: number;
  /** The built website, for its header and footer. */
  siteDir: string;
  /** /invite, to ask for an invite: on only with INVITE_REQUESTS_ENABLED=1. */
  isInviteRequestOn: boolean;
  /** A visitor may add a resume there: on only with PREVIEW_RESUME_ENABLED=1 as well. */
  isPreviewResumeOn: boolean;
  /** Where the interview recorder can be added. Null until it is in the store. */
  recorderStoreUrl: string | null;
  appName: string;
  appUrl: string;
  /** Who complaints about groups go to. Null until the founder names one, and then no line shows. */
  grievanceOfficer: { name: string; email: string } | null;
  /** Connect-your-AI: the kill switch, the limits, and whether Gmail text may be read. */
  mcp: { isEnabled: boolean; callsPerMinute: number; callsPerDay: number; shareGmailText: boolean };
  /** People may let Rolish read job sites' emails in their Gmail. */
  isAlertMailEnabled: boolean;
  /** The early-access list. In production it takes nobody in until all three values are set. */
  waitlist: {
    isOpen: boolean;
    /** For example "https://rolish.in". Null means no other site may post to it. */
    siteOrigin: string | null;
    legalName: string | null;
    contactEmail: string | null;
  };
  databaseUrl: string;
  databasePoolSize: number;
  authSecret: string;
  /** The only addresses that may use Rolish, or null when it is open to everyone. */
  invitedEmails: ReadonlySet<string> | null;
  /** The only people who are offered to connect Gmail, or null for everyone. */
  gmailTesters: ReadonlySet<string> | null;
  geminiApiKey: string | undefined;
  anthropicApiKey: string | undefined;
  /** Set when a Google client is configured. */
  google: GoogleConfig | undefined;
  /** Base64 keys for stored tokens: the first seals, all open. Empty only in production without Gmail. */
  tokenKeys: string[];
  gemini: { fastModel: string; qualityModel: string; timeoutMs: number };
  claude: { fastModel: string; qualityModel: string; timeoutMs: number };
  /** Absolute path of the fake AI's canned answers, if any. */
  fakeLlmFixtures: string | undefined;
  /** Absolute path of the fake web reader's pages, if any. */
  fakeWebFixtures: string | undefined;
  adapters: {
    llm: 'fake' | 'claude' | 'gemini' | 'off';
    jobFeed: 'fake' | 'live' | 'off';
    webResearch: 'fake' | 'live' | 'off';
    webSearch: 'fake' | 'claude' | 'off';
    mail: 'dev' | 'gmail' | 'fake' | 'off';
    emailFinder: 'fake' | 'hunter' | 'off';
    payments: 'fake' | 'razorpay' | 'off';
    payouts: 'fake' | 'off';
    storage: 'local';
    notify: 'dev' | 'webhook' | 'resend';
  };
  hunterApiKey: string | undefined;
  /** Set when `adapters.payments` is "razorpay". */
  razorpay:
    | { keyId: string; keySecret: string; webhookSecret: string | undefined; isLive: boolean }
    | undefined;
  /** Real money may be sent to insiders. Off unless PAYOUTS_LIVE is exactly yes. */
  arePayoutsLive: boolean;
  /** The first day of plans and passes in India ("2027-02-01"), or null: there are none. */
  plansOpenFrom: string | null;
  /** When a pitch by the person's own AI is counted. The rule itself: `countsAgainstPlan`. */
  ownAiPitchesCount: OwnAiRule;
  /** The free six months for the first companies. Off unless FOUNDING_OFFER is exactly yes. */
  isFoundingOffered: boolean;
  /** Whether the side panel that is handed out reads LinkedIn: its set-up page says the same. */
  doesPanelReadLinkedIn: boolean;
  emailFinderCreditsPerMonth: number;
  prepResearchPerDay: number;
  aiDollarsPerDay: number;
  /** Set when `adapters.notify` is "webhook". */
  notifyWebhook: { url: string; secret: string } | undefined;
  resend: { apiKey: string; from: string } | undefined;
  /** Absolute path of the local storage folder. */
  storageDir: string;
  logLevel: LogLevel;
  /** Seconds between the worker's looks for due follow-ups and new replies. */
  outreachTickSeconds: number;
  /**
   * Proxies in front of the app whose X-Forwarded-For entries can be believed. 0 means
   * the header is ignored and callers' addresses are unknown (no per-address limits).
   */
  trustedProxyHops: number;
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

/**
 * What must be true before a production process may start. A stand-in adapter in
 * production would quietly do the wrong thing (the development mailbox, for one, keeps
 * sign-in codes readable in the database), so each is refused by name. Every problem
 * is listed at once; values are never printed.
 */
function productionProblems(
  values: z.infer<typeof schema>,
  given: Record<string, string | undefined>,
): string[] {
  const problems: string[] = [];
  // Both have a default that is right only on a developer's machine.
  if (!given.APP_URL) {
    problems.push(
      'APP_URL is required: the https address people open. Links in emails point to it.',
    );
  } else if (new URL(values.APP_URL).protocol !== 'https:') {
    problems.push('APP_URL must use HTTPS: links in emails and the assistant sign-in use it.');
  }
  if (!given.DATABASE_URL) problems.push('DATABASE_URL is required.');
  else if (!isDatabaseLinkSafe(values.DATABASE_URL)) {
    problems.push(
      'DATABASE_URL must end in sslmode=verify-full when the database is on another machine, so that nothing in between can read it or stand in for it.',
    );
  }
  if (!values.AUTH_SECRET) {
    problems.push('AUTH_SECRET is required (at least 32 characters).');
  }
  if (!values.INVITED_EMAILS) {
    problems.push(
      'INVITED_EMAILS must be set: the addresses that may use Rolish, separated by commas, or "everyone".',
    );
  }
  if (!values.NOTIFY_ADAPTER || values.NOTIFY_ADAPTER === 'dev') {
    problems.push(
      'NOTIFY_ADAPTER must be a real adapter (resend or webhook): the development mailbox stores sign-in codes in plain text.',
    );
  } else if (values.NOTIFY_ADAPTER === 'resend') {
    if (/@resend\.dev>?$/i.test(values.NOTIFY_FROM ?? '')) {
      problems.push(
        'NOTIFY_FROM must be on a domain of our own: Resend’s test address reaches nobody else.',
      );
    }
  } else if (values.NOTIFY_WEBHOOK_URL) {
    const url = new URL(values.NOTIFY_WEBHOOK_URL);
    if (url.protocol !== 'https:' && !LOOPBACK_HOSTS.has(url.hostname)) {
      problems.push('NOTIFY_WEBHOOK_URL must use HTTPS unless it points at this machine.');
    }
  }
  const fakes = (
    [
      ['LLM_ADAPTER', 'claude, gemini or off'],
      ['JOB_FEED_ADAPTER', 'live or off'],
      ['WEB_RESEARCH_ADAPTER', 'live or off'],
      ['WEB_SEARCH_ADAPTER', 'claude or off'],
      ['MAIL_ADAPTER', 'gmail or off'],
      ['EMAIL_FINDER_ADAPTER', 'hunter or off'],
      ['PAYMENTS_ADAPTER', 'off'],
      ['PAYOUTS_ADAPTER', 'off'],
    ] as const
  ).filter(([name]) => values[name] === 'fake');
  for (const [name, allowed] of fakes) {
    problems.push(`${name}=fake is a test stand-in. Use ${allowed}, or leave it unset for off.`);
  }
  if (values.MAIL_ADAPTER === 'dev') {
    problems.push(
      'MAIL_ADAPTER=dev is the development mailbox: it keeps candidates’ mail in the database and sends nothing. Use gmail or off, or leave it unset for off.',
    );
  }
  if (values.MAIL_ADAPTER === 'gmail') {
    if (!values.TOKEN_ENCRYPTION_KEY) {
      problems.push(
        'TOKEN_ENCRYPTION_KEY is required when MAIL_ADAPTER=gmail (32 random bytes in base64: openssl rand -base64 32).',
      );
    }
    if (!values.GMAIL_TESTERS) {
      problems.push(
        'GMAIL_TESTERS is required when MAIL_ADAPTER=gmail: the addresses Google lets in, or "everyone" once it has approved the app.',
      );
    }
  }
  if (values.GOOGLE_TEST_BASE_URL) {
    problems.push('GOOGLE_TEST_BASE_URL must not be set: it points at a stand-in for Google.');
  }
  if (values.FAKE_LLM_FIXTURES) problems.push('FAKE_LLM_FIXTURES must not be set.');
  if (values.FAKE_WEB_FIXTURES) problems.push('FAKE_WEB_FIXTURES must not be set.');
  if (values.JOB_PAGES_ENABLED === '1' && !values.SITE_URL?.startsWith('https://')) {
    problems.push('JOB_PAGES_ENABLED=1 needs SITE_URL (https): the pages stand on the website.');
  }
  if (values.DEV_TOOLS === '1') {
    problems.push('DEV_TOOLS must not be on: it exposes development-only pages.');
  }
  if (values.TRUSTED_PROXY_HOPS === undefined) {
    problems.push(
      'TRUSTED_PROXY_HOPS must be set: the number of your own proxies in front of the app (0 if none).',
    );
  }
  return problems;
}

/** On this machine, or encrypted with the server's certificate checked. */
function isDatabaseLinkSafe(address: string): boolean {
  if (!URL.canParse(address)) return false;
  const url = new URL(address);
  return (
    LOOPBACK_HOSTS.has(url.hostname) ||
    (url.hostname !== '' && url.searchParams.getAll('sslmode').join() === 'verify-full')
  );
}

function googleConfig(values: z.infer<typeof schema>, appUrl: string): GoogleConfig | undefined {
  if (!values.GOOGLE_CLIENT_ID || !values.GOOGLE_CLIENT_SECRET) return undefined;
  const test = values.GOOGLE_TEST_BASE_URL?.replace(/\/$/, '');
  return {
    clientId: values.GOOGLE_CLIENT_ID,
    clientSecret: values.GOOGLE_CLIENT_SECRET,
    redirectUri: `${appUrl}/api/gmail/callback`,
    endpoints: {
      authorize: `${test ?? 'https://accounts.google.com'}/o/oauth2/v2/auth`,
      token: `${test ?? 'https://oauth2.googleapis.com'}/token`,
      revoke: `${test ?? 'https://oauth2.googleapis.com'}/revoke`,
      gmail: `${test ?? 'https://gmail.googleapis.com'}/gmail/v1/users/me`,
    },
  };
}

function waitlistConfig(values: z.infer<typeof schema>): Config['waitlist'] {
  const isProduction = values.NODE_ENV === 'production';
  const site = values.SITE_URL ?? (isProduction ? undefined : 'http://localhost:3105');
  return {
    isOpen:
      !isProduction ||
      Boolean(values.SITE_URL && values.COMPANY_LEGAL_NAME && values.PRIVACY_CONTACT_EMAIL),
    siteOrigin: site ? new URL(site).origin : null,
    legalName: values.COMPANY_LEGAL_NAME ?? null,
    contactEmail: values.PRIVACY_CONTACT_EMAIL ?? null,
  };
}

/** Outside production a key is derived from AUTH_SECRET, so nothing extra is needed to try Gmail. */
function tokenKeys(values: z.infer<typeof schema>): string[] {
  const keys = [values.TOKEN_ENCRYPTION_KEY, values.TOKEN_ENCRYPTION_KEY_PREVIOUS].filter(
    (key): key is string => key !== undefined,
  );
  if (values.TOKEN_ENCRYPTION_KEY || values.NODE_ENV === 'production') return keys;
  const derived = hkdfSync(
    'sha256',
    values.AUTH_SECRET ?? DEV_AUTH_SECRET,
    '',
    'rolish token encryption (development)',
    32,
  );
  return [Buffer.from(derived).toString('base64'), ...keys];
}

export function loadConfig(options: LoadConfigOptions = {}): Config {
  const cwd = options.cwd ?? process.cwd();
  const env = options.env ?? process.env;
  const files = options.envFiles ?? (env.ENV_FILES === 'off' ? [] : defaultEnvFiles(cwd));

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

  const problems: string[] = [];
  if (values.LLM_ADAPTER === 'gemini' && !values.GEMINI_API_KEY) {
    problems.push('GEMINI_API_KEY is required when LLM_ADAPTER=gemini.');
  }
  if (values.LLM_ADAPTER === 'claude') {
    if (!values.ANTHROPIC_API_KEY) {
      problems.push('ANTHROPIC_API_KEY is required when LLM_ADAPTER=claude.');
    }
    if (!values.GEMINI_API_KEY) {
      problems.push(
        'GEMINI_API_KEY is required when LLM_ADAPTER=claude too: Claude cannot write down recordings.',
      );
    }
  }
  if (values.WEB_SEARCH_ADAPTER === 'claude' && !values.ANTHROPIC_API_KEY) {
    problems.push('ANTHROPIC_API_KEY is required when WEB_SEARCH_ADAPTER=claude.');
  }
  if (values.EMAIL_FINDER_ADAPTER === 'hunter' && !values.HUNTER_API_KEY) {
    problems.push('HUNTER_API_KEY is required when EMAIL_FINDER_ADAPTER=hunter.');
  }
  if (values.PAYMENTS_ADAPTER === 'razorpay') {
    if (!values.RAZORPAY_KEY_ID || !values.RAZORPAY_KEY_SECRET) {
      problems.push(
        'RAZORPAY_KEY_ID and RAZORPAY_KEY_SECRET are required when PAYMENTS_ADAPTER=razorpay.',
      );
    } else if (
      !values.RAZORPAY_KEY_ID.startsWith('rzp_test_') &&
      (values.PAYMENTS_LIVE !== 'yes' || !values.RAZORPAY_KEY_ID.startsWith('rzp_live_'))
    ) {
      problems.push(
        'RAZORPAY_KEY_ID is not a test key (rzp_test_). Real money needs a rzp_live_ key and PAYMENTS_LIVE=yes.',
      );
    } else if (values.RAZORPAY_KEY_ID.startsWith('rzp_live_') && !values.RAZORPAY_WEBHOOK_SECRET) {
      problems.push('RAZORPAY_WEBHOOK_SECRET is required to take real payments.');
    }
  }
  if (!values.GOOGLE_CLIENT_ID !== !values.GOOGLE_CLIENT_SECRET) {
    problems.push('GOOGLE_CLIENT_ID and GOOGLE_CLIENT_SECRET must be set together.');
  } else if (values.MAIL_ADAPTER === 'gmail' && !values.GOOGLE_CLIENT_ID) {
    problems.push(
      'GOOGLE_CLIENT_ID and GOOGLE_CLIENT_SECRET are required when MAIL_ADAPTER=gmail.',
    );
  }
  if (values.NOTIFY_ADAPTER === 'webhook') {
    if (!values.NOTIFY_WEBHOOK_URL) {
      problems.push('NOTIFY_WEBHOOK_URL is required when NOTIFY_ADAPTER=webhook.');
    }
    if (!values.NOTIFY_WEBHOOK_SECRET) {
      problems.push(
        'NOTIFY_WEBHOOK_SECRET is required when NOTIFY_ADAPTER=webhook (at least 16 characters).',
      );
    }
  }
  if (values.NOTIFY_ADAPTER === 'resend') {
    for (const name of ['RESEND_API_KEY', 'NOTIFY_FROM'] as const) {
      if (!values[name]) problems.push(`${name} is required when NOTIFY_ADAPTER=resend.`);
    }
  }
  if (isProduction) problems.push(...productionProblems(values, cleaned));
  if (problems.length > 0) {
    const lead = isProduction ? 'Production cannot start' : 'Invalid configuration';
    throw new ConfigError(`${lead}:\n- ${problems.join('\n- ')}\nSee app/.env.example.`);
  }

  // Outside production a port with nothing chosen gets its stand-in. In production it is off.
  const standIn = <T extends string>(chosen: T | undefined, fallback: T): T | 'off' =>
    chosen ?? (isProduction ? 'off' : fallback);
  const notify = values.NOTIFY_ADAPTER ?? 'dev';
  const appUrl = values.APP_URL.replace(/\/$/, '');

  return {
    env: values.NODE_ENV,
    isProduction,
    devToolsEnabled: values.DEV_TOOLS === '1' && !isProduction,
    isPreviewOn: values.PREVIEW_ENABLED === '1',
    isCheckOn: values.CHECK_ENABLED === '1',
    areJobPagesOn: values.JOB_PAGES_ENABLED === '1',
    jobSources: JOB_BOARD_IDS.filter(
      (board) => !isOptionalBoard(board) || values.JOB_SOURCES.includes(board),
    ),
    jobSyncHours: values.JOB_SYNC_HOURS,
    siteDir: path.resolve(cwd, values.SITE_DIR ?? '../site'),
    isInviteRequestOn: values.INVITE_REQUESTS_ENABLED === '1',
    recorderStoreUrl: values.RECORDER_STORE_URL ?? null,
    isPreviewResumeOn: values.PREVIEW_ENABLED === '1' && values.PREVIEW_RESUME_ENABLED === '1',
    appName: values.APP_NAME,
    appUrl,
    grievanceOfficer:
      values.GRIEVANCE_OFFICER_NAME && values.GRIEVANCE_OFFICER_EMAIL
        ? { name: values.GRIEVANCE_OFFICER_NAME, email: values.GRIEVANCE_OFFICER_EMAIL }
        : null,
    mcp: {
      isEnabled: values.MCP_ENABLED === '1',
      callsPerMinute: values.MCP_CALLS_PER_MINUTE,
      callsPerDay: values.MCP_CALLS_PER_DAY,
      shareGmailText: values.MCP_SHARE_GMAIL_TEXT === '1',
    },
    isAlertMailEnabled: values.ALERT_MAIL_ENABLED === '1',
    waitlist: waitlistConfig(values),
    databaseUrl: values.NODE_ENV === 'test' ? values.TEST_DATABASE_URL : values.DATABASE_URL,
    databasePoolSize: values.DATABASE_POOL_SIZE,
    authSecret: values.AUTH_SECRET ?? DEV_AUTH_SECRET,
    invitedEmails: onlyThese(values.INVITED_EMAILS),
    gmailTesters: onlyThese(values.GMAIL_TESTERS),
    geminiApiKey: values.GEMINI_API_KEY,
    anthropicApiKey: values.ANTHROPIC_API_KEY,
    google: googleConfig(values, appUrl),
    tokenKeys: tokenKeys(values),
    gemini: {
      fastModel: values.GEMINI_MODEL_FAST,
      qualityModel: values.GEMINI_MODEL_QUALITY,
      timeoutMs: values.GEMINI_TIMEOUT_MS,
    },
    claude: {
      fastModel: values.ANTHROPIC_MODEL_FAST,
      qualityModel: values.ANTHROPIC_MODEL_QUALITY,
      timeoutMs: values.ANTHROPIC_TIMEOUT_MS,
    },
    fakeLlmFixtures: values.FAKE_LLM_FIXTURES
      ? path.resolve(cwd, values.FAKE_LLM_FIXTURES)
      : undefined,
    fakeWebFixtures: values.FAKE_WEB_FIXTURES
      ? path.resolve(cwd, values.FAKE_WEB_FIXTURES)
      : undefined,
    adapters: {
      llm: standIn(values.LLM_ADAPTER, 'fake'),
      jobFeed: standIn(values.JOB_FEED_ADAPTER, 'fake'),
      webResearch: standIn(values.WEB_RESEARCH_ADAPTER, 'fake'),
      webSearch: standIn(
        values.WEB_SEARCH_ADAPTER ?? (values.LLM_ADAPTER === 'claude' ? 'claude' : undefined),
        'fake',
      ),
      mail: standIn(values.MAIL_ADAPTER, 'dev'),
      emailFinder: standIn(values.EMAIL_FINDER_ADAPTER, 'fake'),
      payments: standIn(values.PAYMENTS_ADAPTER, 'fake'),
      payouts: standIn(values.PAYOUTS_ADAPTER, 'fake'),
      storage: values.STORAGE_ADAPTER,
      notify,
    },
    hunterApiKey: values.HUNTER_API_KEY,
    razorpay:
      values.PAYMENTS_ADAPTER === 'razorpay' && values.RAZORPAY_KEY_ID && values.RAZORPAY_KEY_SECRET
        ? {
            keyId: values.RAZORPAY_KEY_ID,
            keySecret: values.RAZORPAY_KEY_SECRET,
            webhookSecret: values.RAZORPAY_WEBHOOK_SECRET,
            isLive: values.RAZORPAY_KEY_ID.startsWith('rzp_live_'),
          }
        : undefined,
    arePayoutsLive: values.PAYOUTS_LIVE === 'yes',
    plansOpenFrom: values.PLANS_OPEN_FROM ?? null,
    ownAiPitchesCount: values.OWN_AI_PITCHES_COUNT,
    isFoundingOffered: values.FOUNDING_OFFER === 'yes',
    doesPanelReadLinkedIn: values.ROLISH_PANEL_LINKEDIN !== 'no',
    emailFinderCreditsPerMonth: values.EMAIL_FINDER_CREDITS_PER_MONTH,
    prepResearchPerDay: values.PREP_RESEARCH_PER_DAY,
    aiDollarsPerDay: values.AI_DOLLARS_PER_DAY,
    notifyWebhook:
      notify === 'webhook' && values.NOTIFY_WEBHOOK_URL && values.NOTIFY_WEBHOOK_SECRET
        ? { url: values.NOTIFY_WEBHOOK_URL, secret: values.NOTIFY_WEBHOOK_SECRET }
        : undefined,
    resend:
      notify === 'resend' && values.RESEND_API_KEY && values.NOTIFY_FROM
        ? { apiKey: values.RESEND_API_KEY, from: values.NOTIFY_FROM }
        : undefined,
    storageDir: path.resolve(cwd, values.STORAGE_DIR),
    logLevel: values.LOG_LEVEL ?? (values.NODE_ENV === 'test' ? 'error' : 'info'),
    outreachTickSeconds: values.OUTREACH_TICK_SECONDS,
    trustedProxyHops: values.TRUSTED_PROXY_HOPS ?? 0,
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
