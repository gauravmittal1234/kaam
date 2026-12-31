import { mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { PRODUCTION_ENV } from '@/test/config';
import { ConfigError, loadConfig, parseEnvFile } from './config';

function envFile(contents: string): string {
  const dir = mkdtempSync(path.join(tmpdir(), 'rolish-config-'));
  const file = path.join(dir, '.env');
  writeFileSync(file, contents);
  return file;
}

describe('parseEnvFile', () => {
  it('reads KEY=VALUE lines, ignoring comments, blanks and surrounding quotes', () => {
    expect(parseEnvFile('# note\n\nA=1\nB="two words"\nC=\'x\'\nexport D=4\nE=a=b\n')).toEqual({
      A: '1',
      B: 'two words',
      C: 'x',
      D: '4',
      E: 'a=b',
    });
  });
});

describe('the waitlist', () => {
  const load = (env: Record<string, string>) => loadConfig({ env, envFiles: [] }).waitlist;
  const named = {
    SITE_URL: 'https://site.example.test/start.html',
    COMPANY_LEGAL_NAME: 'Example Labs (fictional)',
    PRIVACY_CONTACT_EMAIL: 'privacy@example.test',
  };

  it('takes nobody in in production until the site, the legal name and a contact are set', () => {
    expect(load(PRODUCTION_ENV)).toEqual({
      isOpen: false,
      siteOrigin: null,
      legalName: null,
      contactEmail: null,
    });
    for (const missing of Object.keys(named)) {
      expect(load({ ...PRODUCTION_ENV, ...named, [missing]: '' }).isOpen, missing).toBe(false);
    }
    expect(load({ ...PRODUCTION_ENV, ...named })).toEqual({
      isOpen: true,
      siteOrigin: 'https://site.example.test',
      legalName: 'Example Labs (fictional)',
      contactEmail: 'privacy@example.test',
    });
  });

  it('works on a developer’s machine with nothing set', () => {
    expect(load({ NODE_ENV: 'development' })).toMatchObject({
      isOpen: true,
      siteOrigin: 'http://localhost:3105',
    });
  });
});

describe('loadConfig', () => {
  it('uses safe development defaults when nothing is set', () => {
    const config = loadConfig({ env: { NODE_ENV: 'development' }, envFiles: [] });
    expect(config.env).toBe('development');
    expect(config.appName).toBe('Rolish');
    expect(config.appUrl).toBe('http://localhost:3100');
    expect(config.databaseUrl).toBe('postgres://localhost/kaam_dev');
    expect(config.adapters).toEqual({
      llm: 'fake',
      jobFeed: 'fake',
      webResearch: 'fake',
      mail: 'dev',
      webSearch: 'fake',
      emailFinder: 'fake',
      payments: 'fake',
      payouts: 'fake',
      storage: 'local',
      notify: 'dev',
    });
    // Development tools are an explicit opt-in, even outside production.
    expect(config.devToolsEnabled).toBe(false);
    expect(config.geminiApiKey).toBeUndefined();
  });

  it('points at the test database under NODE_ENV=test', () => {
    const config = loadConfig({
      env: { NODE_ENV: 'test', DATABASE_URL: 'postgres://localhost/kaam_dev' },
      envFiles: [],
    });
    expect(config.databaseUrl).toBe('postgres://localhost/kaam_test');
  });

  it('reads files in order, later files winning, and the real environment winning over both', () => {
    const root = envFile('APP_NAME=FromRoot\nGEMINI_API_KEY=root-key\nLOG_LEVEL=warn\n');
    const local = envFile('APP_NAME=FromLocal\nLOG_LEVEL=error\n');
    const config = loadConfig({
      env: { NODE_ENV: 'development', LOG_LEVEL: 'debug' },
      envFiles: [root, local],
    });
    expect(config.appName).toBe('FromLocal');
    expect(config.geminiApiKey).toBe('root-key');
    expect(config.logLevel).toBe('debug');
  });

  it('skips files that do not exist and treats empty values as unset', () => {
    const config = loadConfig({
      env: { NODE_ENV: 'development', APP_NAME: '' },
      envFiles: ['/nonexistent/rolish/.env'],
    });
    expect(config.appName).toBe('Rolish');
  });

  it('turns development tools on only when asked', () => {
    const load = (DEV_TOOLS?: string) =>
      loadConfig({ env: { NODE_ENV: 'development', DEV_TOOLS }, envFiles: [] });
    expect(load('1').devToolsEnabled).toBe(true);
    expect(load('0').devToolsEnabled).toBe(false);
    expect(() => load('yes please')).toThrow(/DEV_TOOLS/);
  });

  it('names the bad variable without echoing its value', () => {
    let error: unknown;
    try {
      loadConfig({
        env: { NODE_ENV: 'development', AUTH_SECRET: 'tooshort-value', LLM_ADAPTER: 'nonsense' },
        envFiles: [],
      });
    } catch (caught) {
      error = caught;
    }
    expect(error).toBeInstanceOf(ConfigError);
    const message = (error as Error).message;
    expect(message).toContain('AUTH_SECRET');
    expect(message).toContain('LLM_ADAPTER');
    expect(message).not.toContain('tooshort-value');
    expect(message).not.toContain('nonsense');
  });

  it('rejects an APP_URL that is not a URL', () => {
    expect(() =>
      loadConfig({ env: { NODE_ENV: 'development', APP_URL: 'not a url' }, envFiles: [] }),
    ).toThrow(/APP_URL/);
  });
});

describe('loadConfig: trusted proxies', () => {
  const load = (value?: string) =>
    loadConfig({ env: { NODE_ENV: 'development', TRUSTED_PROXY_HOPS: value }, envFiles: [] });

  it('trusts no proxy unless told to', () => {
    expect(load().trustedProxyHops).toBe(0);
  });

  it('reads the number of proxies in front of the app', () => {
    expect(load('2').trustedProxyHops).toBe(2);
  });

  it.each(['-1', '1.5', 'many', '11'])('refuses %j', (value) => {
    expect(() => load(value)).toThrow(/TRUSTED_PROXY_HOPS/);
  });
});

describe('loadConfig: AI provider', () => {
  it('defaults to current Gemini model names, each overridable', () => {
    const defaults = loadConfig({ env: { NODE_ENV: 'development' }, envFiles: [] });
    expect(defaults.gemini).toEqual({
      fastModel: 'gemini-helium',
      qualityModel: 'gemini-4-carbon',
      timeoutMs: 120_000,
    });
    const custom = loadConfig({
      env: {
        NODE_ENV: 'development',
        GEMINI_MODEL_FAST: 'fast-x',
        GEMINI_MODEL_QUALITY: 'quality-y',
        GEMINI_TIMEOUT_MS: '5000',
      },
      envFiles: [],
    });
    expect(custom.gemini).toEqual({
      fastModel: 'fast-x',
      qualityModel: 'quality-y',
      timeoutMs: 5000,
    });
  });

  it('accepts the gemini adapter only when a key is set, without printing the key', () => {
    expect(() =>
      loadConfig({ env: { NODE_ENV: 'development', LLM_ADAPTER: 'gemini' }, envFiles: [] }),
    ).toThrow(/GEMINI_API_KEY/);
    const config = loadConfig({
      env: { NODE_ENV: 'development', LLM_ADAPTER: 'gemini', GEMINI_API_KEY: 'k-123456789' },
      envFiles: [],
    });
    expect(config.adapters.llm).toBe('gemini');
  });

  it('accepts the claude adapter only with both keys: Gemini still writes down recordings', () => {
    const load = (env: Record<string, string>) =>
      loadConfig({ env: { NODE_ENV: 'development', LLM_ADAPTER: 'claude', ...env }, envFiles: [] });
    expect(() => load({ GEMINI_API_KEY: 'k-123456789' })).toThrow(/ANTHROPIC_API_KEY/);
    expect(() => load({ ANTHROPIC_API_KEY: 'k-123456789' })).toThrow(/GEMINI_API_KEY/);
    const config = load({ ANTHROPIC_API_KEY: 'k-123456789', GEMINI_API_KEY: 'k-987654321' });
    expect(config.adapters.llm).toBe('claude');
    expect(config.aiDollarsPerDay).toBe(5);
    expect(config.prepResearchPerDay).toBe(10);
    expect(config.claude).toEqual({
      fastModel: 'claude-haiku-5-5',
      qualityModel: 'claude-sonnet-5-6',
      timeoutMs: 180_000,
    });
  });

  it('reads a fake-AI fixtures path, and refuses it in production', () => {
    const config = loadConfig({
      env: { NODE_ENV: 'development', FAKE_LLM_FIXTURES: './e2e/fixtures/llm.json' },
      envFiles: [],
      cwd: '/srv/app',
    });
    expect(config.fakeLlmFixtures).toBe('/srv/app/e2e/fixtures/llm.json');
    expect(() =>
      loadConfig({
        env: { ...PRODUCTION_ENV, FAKE_LLM_FIXTURES: './f.json' },
        envFiles: [],
      }),
    ).toThrow(/FAKE_LLM_FIXTURES/);
  });

  it('reads a fake-web fixtures path, and refuses it in production', () => {
    const config = loadConfig({
      env: { NODE_ENV: 'development', FAKE_WEB_FIXTURES: './e2e/fixtures/web.json' },
      envFiles: [],
      cwd: '/srv/app',
    });
    expect(config.fakeWebFixtures).toBe('/srv/app/e2e/fixtures/web.json');
    expect(loadConfig({ env: { NODE_ENV: 'development' }, envFiles: [] }).fakeWebFixtures).toBe(
      undefined,
    );
    expect(() =>
      loadConfig({
        env: { ...PRODUCTION_ENV, FAKE_WEB_FIXTURES: './w.json' },
        envFiles: [],
      }),
    ).toThrow(/FAKE_WEB_FIXTURES/);
  });

  it('rejects an unknown web reader name', () => {
    expect(() =>
      loadConfig({ env: { NODE_ENV: 'development', WEB_RESEARCH_ADAPTER: 'curl' }, envFiles: [] }),
    ).toThrow(/WEB_RESEARCH_ADAPTER/);
  });
});

const TOKEN_KEY = Buffer.alloc(32, 7).toString('base64');
const GMAIL_ENV = {
  MAIL_ADAPTER: 'gmail',
  GOOGLE_CLIENT_ID: 'test-client.apps.example.test',
  GOOGLE_CLIENT_SECRET: 'test-client-secret-value',
  TOKEN_ENCRYPTION_KEY: TOKEN_KEY,
  GMAIL_TESTERS: 'everyone',
};

describe('loadConfig: Google', () => {
  const messageOf = (env: Record<string, string | undefined>): string => {
    try {
      loadConfig({ env, envFiles: [] });
    } catch (error) {
      expect(error).toBeInstanceOf(ConfigError);
      return (error as Error).message;
    }
    return 'started';
  };

  it('is absent until a client is set, and needs both halves', () => {
    expect(loadConfig({ env: {}, envFiles: [] }).google).toBeUndefined();
    expect(messageOf({ GOOGLE_CLIENT_ID: 'only-the-id' })).toMatch(/GOOGLE_CLIENT_SECRET/);
    const message = messageOf({ GOOGLE_CLIENT_SECRET: 'only-the-secret' });
    expect(message).toMatch(/GOOGLE_CLIENT_ID/);
    expect(message).not.toContain('only-the-secret');
  });

  it('is required for the Gmail mail adapter', () => {
    expect(messageOf({ MAIL_ADAPTER: 'gmail' })).toMatch(/GOOGLE_CLIENT_ID/);
  });

  it('knows who may connect, and on the live server has to be told', () => {
    const testersOf = (GMAIL_TESTERS?: string) =>
      loadConfig({ env: { ...GMAIL_ENV, GMAIL_TESTERS }, envFiles: [] }).gmailTesters;
    expect(testersOf('Asha@Example.test, ravi@example.test')).toEqual(
      new Set(['asha@example.test', 'ravi@example.test']),
    );
    expect(testersOf('everyone')).toBeNull();
    expect(testersOf()).toBeNull();
    expect(messageOf({ ...GMAIL_ENV, NODE_ENV: 'production', GMAIL_TESTERS: undefined })).toMatch(
      /GMAIL_TESTERS is required/,
    );
  });

  it('uses Google’s own addresses and the callback under APP_URL', () => {
    const { google } = loadConfig({
      env: { ...GMAIL_ENV, APP_URL: 'http://localhost:3100/' },
      envFiles: [],
    });
    expect(google).toEqual({
      clientId: GMAIL_ENV.GOOGLE_CLIENT_ID,
      clientSecret: GMAIL_ENV.GOOGLE_CLIENT_SECRET,
      redirectUri: 'http://localhost:3100/api/gmail/callback',
      endpoints: {
        authorize: 'https://accounts.google.com/o/oauth2/v2/auth',
        token: 'https://oauth2.googleapis.com/token',
        revoke: 'https://oauth2.googleapis.com/revoke',
        gmail: 'https://gmail.googleapis.com/gmail/v1/users/me',
      },
    });
  });

  it('can be pointed at a stand-in on this machine, and nowhere else', () => {
    const at = (url: string) => ({ ...GMAIL_ENV, GOOGLE_TEST_BASE_URL: url });
    const { google } = loadConfig({ env: at('http://127.0.0.1:3194/'), envFiles: [] });
    expect(google!.endpoints).toEqual({
      authorize: 'http://127.0.0.1:3194/o/oauth2/v2/auth',
      token: 'http://127.0.0.1:3194/token',
      revoke: 'http://127.0.0.1:3194/revoke',
      gmail: 'http://127.0.0.1:3194/gmail/v1/users/me',
    });
    for (const url of [
      'http://192.168.1.5:3194',
      'https://google.example.test',
      'http://127.0.0.1.example.test',
      'http://user@evil.example.test',
      'http://localhost@evil.example.test',
    ]) {
      expect(messageOf(at(url)), url).toMatch(/GOOGLE_TEST_BASE_URL/);
    }
    expect(messageOf({ ...PRODUCTION_ENV, ...at('http://127.0.0.1:3194') })).toMatch(
      /GOOGLE_TEST_BASE_URL must not be set/,
    );
  });

  it('derives a token key in development, and requires a real one in production', () => {
    const [derived] = loadConfig({ env: {}, envFiles: [] }).tokenKeys;
    expect(Buffer.from(derived!, 'base64')).toHaveLength(32);
    const own = loadConfig({ env: { AUTH_SECRET: 's'.repeat(40) }, envFiles: [] }).tokenKeys[0];
    expect(own).not.toBe(derived);
    expect(own).not.toContain('sss');
    expect(messageOf({ ...PRODUCTION_ENV, ...GMAIL_ENV, TOKEN_ENCRYPTION_KEY: undefined })).toMatch(
      /TOKEN_ENCRYPTION_KEY/,
    );
    expect(loadConfig({ env: PRODUCTION_ENV, envFiles: [] }).tokenKeys).toEqual([]);
  });

  it('accepts only a 32-byte token key, never echoes it, and keeps an earlier one', () => {
    const short = Buffer.alloc(16, 9).toString('base64');
    const message = messageOf({ TOKEN_ENCRYPTION_KEY: short });
    expect(message).toMatch(/TOKEN_ENCRYPTION_KEY/);
    expect(message).not.toContain(short);
    const old = Buffer.alloc(32, 3).toString('base64');
    expect(
      loadConfig({
        env: { TOKEN_ENCRYPTION_KEY: TOKEN_KEY, TOKEN_ENCRYPTION_KEY_PREVIOUS: old },
        envFiles: [],
      }).tokenKeys,
    ).toEqual([TOKEN_KEY, old]);
  });
});

describe('loadConfig: production', () => {
  const production = (changes: Record<string, string | undefined> = {}) =>
    loadConfig({ env: { ...PRODUCTION_ENV, ...changes }, envFiles: [] });
  const messageOf = (changes: Record<string, string | undefined>): string => {
    try {
      production(changes);
    } catch (error) {
      expect(error).toBeInstanceOf(ConfigError);
      return (error as Error).message;
    }
    return 'started';
  };

  it('starts with real adapters, and everything not built yet switched off', () => {
    const config = production();
    expect(config.isProduction).toBe(true);
    expect(config.devToolsEnabled).toBe(false);
    expect(config.adapters).toEqual({
      llm: 'off',
      jobFeed: 'off',
      webResearch: 'off',
      mail: 'off',
      webSearch: 'off',
      emailFinder: 'off',
      payments: 'off',
      payouts: 'off',
      storage: 'local',
      notify: 'webhook',
    });
    expect(config.notifyWebhook).toEqual({
      url: 'https://relay.example.test/notices',
      secret: 'w'.repeat(32),
    });
  });

  it('requires AUTH_SECRET', () => {
    expect(messageOf({ AUTH_SECRET: undefined })).toMatch(/AUTH_SECRET/);
  });

  it.each(['APP_URL', 'DATABASE_URL'])(
    'requires %s, whose default is this machine, and says so in plain words',
    (name) => {
      for (const missing of [undefined, '', '  ']) {
        expect(messageOf({ [name]: missing })).toMatch(
          new RegExp(`Production cannot start[^]*${name} is required`),
        );
      }
    },
  );

  it('requires an https address, with or without Gmail, even on this machine', () => {
    for (const address of ['http://rolish.example.test', 'http://localhost:3100']) {
      const message = messageOf({ APP_URL: address });
      expect(message).toMatch(/APP_URL must use HTTPS/);
      expect(message).not.toContain(address);
    }
    expect(messageOf({ APP_URL: 'https://localhost:3120' })).toBe('started');
  });

  it('refuses the development mailbox, which would store sign-in codes in plain text', () => {
    expect(messageOf({ NOTIFY_ADAPTER: 'dev' })).toMatch(/NOTIFY_ADAPTER/);
    expect(messageOf({ NOTIFY_ADAPTER: undefined })).toMatch(/NOTIFY_ADAPTER/);
  });

  it.each([
    'LLM_ADAPTER',
    'JOB_FEED_ADAPTER',
    'WEB_RESEARCH_ADAPTER',
    'MAIL_ADAPTER',
    'EMAIL_FINDER_ADAPTER',
    'PAYMENTS_ADAPTER',
  ])('refuses the fake for %s', (name) => {
    const message = messageOf({ [name]: 'fake' });
    expect(message).toMatch(/Production cannot start/);
    expect(message).toContain(name);
  });

  it('refuses the development mailbox as the mail adapter, which would keep candidates’ mail in the database unsent', () => {
    const message = messageOf({ MAIL_ADAPTER: 'dev' });
    expect(message).toMatch(/Production cannot start/);
    expect(message).toMatch(/MAIL_ADAPTER=dev/);
  });

  it('accepts the Gmail mail adapter, and leaves mail off when nothing is chosen', () => {
    expect(production(GMAIL_ENV).adapters.mail).toBe('gmail');
    expect(production().adapters.mail).toBe('off');
  });

  it('reads how often job boards are read, and leaves the other sources off until named', () => {
    expect(production()).toMatchObject({
      jobSyncHours: 6,
      jobSources: ['greenhouse', 'lever', 'ashby'],
    });
    expect(production({ JOB_SYNC_HOURS: '1' }).jobSyncHours).toBe(1);
    expect(messageOf({ JOB_SYNC_HOURS: '0' })).toMatch(/JOB_SYNC_HOURS/);
    expect(messageOf({ JOB_SYNC_HOURS: '25' })).toMatch(/JOB_SYNC_HOURS/);
    expect(production({ JOB_SOURCES: 'successfactors, Oracle' }).jobSources).toEqual([
      ...['greenhouse', 'lever', 'ashby', 'successfactors', 'oracle'],
    ]);
    expect(messageOf({ JOB_SOURCES: 'linkedin' })).toMatch(/JOB_SOURCES/);
    // Their terms of use ask for written permission first.
    expect(production({ JOB_SOURCES: 'keka' }).jobSources).toContain('keka');
    for (const name of ['amazon', 'cognizant'])
      expect(messageOf({ JOB_SOURCES: `keka,${name}` })).toMatch(/JOB_SOURCES/);
  });

  it('reads how often the worker looks for due follow-ups and new replies', () => {
    expect(production().outreachTickSeconds).toBe(300);
    expect(production({ OUTREACH_TICK_SECONDS: '5' }).outreachTickSeconds).toBe(5);
    expect(messageOf({ OUTREACH_TICK_SECONDS: '0' })).toMatch(/OUTREACH_TICK_SECONDS/);
  });

  it('takes Razorpay with test keys, and refuses real money unless it is asked for', () => {
    const test = {
      PAYMENTS_ADAPTER: 'razorpay',
      RAZORPAY_KEY_ID: 'rzp_test_abc',
      RAZORPAY_KEY_SECRET: 's-123',
    };
    const real = { ...test, RAZORPAY_KEY_ID: 'rzp_live_abc' };
    expect(production(test).razorpay).toMatchObject({ isLive: false, webhookSecret: undefined });
    expect(messageOf({ PAYMENTS_ADAPTER: 'razorpay' })).toMatch(/are required when/);
    expect(messageOf(real)).toMatch(/PAYMENTS_LIVE=yes/);
    expect(messageOf({ ...test, RAZORPAY_KEY_ID: 'other', PAYMENTS_LIVE: 'yes' })).toMatch(/rzp_/);
    expect(messageOf({ ...real, PAYMENTS_LIVE: 'yes' })).toMatch(/WEBHOOK_SECRET/);
    const live = { ...real, PAYMENTS_LIVE: 'yes', RAZORPAY_WEBHOOK_SECRET: 'w-123' };
    expect(production(live).razorpay?.isLive).toBe(true);
  });

  it('takes Hunter as the email finder only with its key, and keeps the month’s credits', () => {
    const hunter = { EMAIL_FINDER_ADAPTER: 'hunter', HUNTER_API_KEY: 'k-123456789' };
    const config = production(hunter);
    expect(config.adapters.emailFinder).toBe('hunter');
    expect(config.hunterApiKey).toBe('k-123456789');
    expect(config.emailFinderCreditsPerMonth).toBe(50);
    expect(
      production({ ...hunter, EMAIL_FINDER_CREDITS_PER_MONTH: '2000' }).emailFinderCreditsPerMonth,
    ).toBe(2000);
    expect(messageOf({ EMAIL_FINDER_ADAPTER: 'hunter' })).toMatch(/HUNTER_API_KEY is required/);
    expect(messageOf({ ...hunter, EMAIL_FINDER_CREDITS_PER_MONTH: '-1' })).toMatch(
      /EMAIL_FINDER_CREDITS_PER_MONTH/,
    );
  });

  it('accepts the real job boards', () => {
    expect(production({ JOB_FEED_ADAPTER: 'live' }).adapters.jobFeed).toBe('live');
  });

  it('accepts the real web reader, and switches it off on request', () => {
    expect(production({ WEB_RESEARCH_ADAPTER: 'live' }).adapters.webResearch).toBe('live');
    expect(production({ WEB_RESEARCH_ADAPTER: 'off' }).adapters.webResearch).toBe('off');
  });

  it('searches the web only where Claude is in use, unless told otherwise', () => {
    const keys = { ANTHROPIC_API_KEY: 'k-123456789', GEMINI_API_KEY: 'k-123456789' };
    const claude = { ...keys, LLM_ADAPTER: 'claude' };
    expect(production(claude).adapters.webSearch).toBe('claude');
    expect(production({ ...claude, WEB_SEARCH_ADAPTER: 'off' }).adapters.webSearch).toBe('off');
    expect(production({ ...keys, LLM_ADAPTER: 'gemini' }).adapters.webSearch).toBe('off');
    expect(messageOf({ WEB_SEARCH_ADAPTER: 'fake' })).toMatch(/WEB_SEARCH_ADAPTER/);
    expect(messageOf({ WEB_SEARCH_ADAPTER: 'claude' })).toMatch(/ANTHROPIC_API_KEY/);
  });

  it('accepts the real AI adapter', () => {
    const config = production({ LLM_ADAPTER: 'gemini', GEMINI_API_KEY: 'k-123456789' });
    expect(config.adapters.llm).toBe('gemini');
  });

  it('refuses development tools', () => {
    expect(messageOf({ DEV_TOOLS: '1' })).toMatch(/DEV_TOOLS/);
    expect(production({ DEV_TOOLS: '0' }).devToolsEnabled).toBe(false);
  });

  it('requires a choice of who may use Rolish', () => {
    expect(messageOf({ INVITED_EMAILS: undefined })).toMatch(/INVITED_EMAILS must be set/);
    expect(messageOf({ INVITED_EMAILS: '' })).toMatch(/INVITED_EMAILS/);
    expect(production({ INVITED_EMAILS: 'everyone' }).invitedEmails).toBeNull();
    expect([
      ...(production({ INVITED_EMAILS: ' Asha@Example.test, ravi@example.test,' }).invitedEmails ??
        []),
    ]).toEqual(['asha@example.test', 'ravi@example.test']);
  });

  it.each([
    'asha',
    '*@example.test',
    'everyone, asha@example.test',
    ',',
    'a@example.test b@x.test',
  ])('refuses the invited list %j without repeating it', (value) => {
    const message = messageOf({ INVITED_EMAILS: value });
    expect(message).toMatch(/INVITED_EMAILS/);
    if (value.length > 1) expect(message).not.toContain(value);
  });

  it('needs a checked, encrypted link to a database on another machine', () => {
    const remote = 'postgres://app:hidden@db.example.test:5432/postgres';
    for (const end of ['', '?sslmode=require', '?sslmode=verify-full&sslmode=disable']) {
      const message = messageOf({ DATABASE_URL: remote + end });
      expect(message).toMatch(/verify-full/);
      expect(message).not.toContain('hidden');
    }
    expect(messageOf({ DATABASE_URL: `${remote}?sslmode=verify-full` })).toBe('started');
    expect(messageOf({ DATABASE_URL: 'postgres://127.0.0.1/rolish' })).toBe('started');
  });

  it('reads how many database connections each process may open', () => {
    expect(production().databasePoolSize).toBe(10);
    expect(production({ DATABASE_POOL_SIZE: '7' }).databasePoolSize).toBe(7);
    expect(messageOf({ DATABASE_POOL_SIZE: '1' })).toMatch(/DATABASE_POOL_SIZE/);
  });

  it('requires the number of trusted proxies to be stated', () => {
    expect(messageOf({ TRUSTED_PROXY_HOPS: undefined })).toMatch(/TRUSTED_PROXY_HOPS/);
    expect(production({ TRUSTED_PROXY_HOPS: '0' }).trustedProxyHops).toBe(0);
  });

  it('needs a webhook address and secret, over HTTPS unless on this machine', () => {
    expect(messageOf({ NOTIFY_WEBHOOK_URL: undefined })).toMatch(/NOTIFY_WEBHOOK_URL/);
    expect(messageOf({ NOTIFY_WEBHOOK_SECRET: undefined })).toMatch(/NOTIFY_WEBHOOK_SECRET/);
    expect(messageOf({ NOTIFY_WEBHOOK_URL: 'http://relay.example.test/n' })).toMatch(/HTTPS/);
    expect(messageOf({ NOTIFY_WEBHOOK_URL: 'http://127.0.0.1:3190/n' })).toBe('started');
    expect(messageOf({ NOTIFY_WEBHOOK_URL: 'http://localhost:3190/n' })).toBe('started');
  });

  it('sends through Resend with a key and a sender on a domain of our own', () => {
    const resend = {
      NOTIFY_ADAPTER: 'resend',
      RESEND_API_KEY: 're_not_a_real_key',
      NOTIFY_FROM: 'Rolish <hello@mail.rolish.example>',
    };
    const config = production(resend);
    expect(config.adapters.notify).toBe('resend');
    expect(config.resend).toEqual({ apiKey: resend.RESEND_API_KEY, from: resend.NOTIFY_FROM });
    expect(messageOf({ ...resend, NOTIFY_FROM: 'hello@mail.rolish.example' })).toBe('started');
    expect(messageOf({ ...resend, RESEND_API_KEY: undefined })).toMatch(/RESEND_API_KEY/);
    expect(messageOf({ ...resend, NOTIFY_FROM: undefined })).toMatch(/NOTIFY_FROM/);
    for (const from of ['Rolish', 'a@b', 'Rolish <hello@x.example>\nBcc: z@x.example']) {
      expect(messageOf({ ...resend, NOTIFY_FROM: from }), from).toMatch(/NOTIFY_FROM/);
    }
    expect(messageOf({ ...resend, NOTIFY_FROM: 'onboarding@resend.dev' })).toMatch(/our own/);
  });

  it('lists every problem at once and never echoes a value', () => {
    const message = messageOf({
      NOTIFY_ADAPTER: 'dev',
      LLM_ADAPTER: 'fake',
      DEV_TOOLS: '1',
      AUTH_SECRET: undefined,
    });
    for (const name of ['NOTIFY_ADAPTER', 'LLM_ADAPTER', 'DEV_TOOLS', 'AUTH_SECRET']) {
      expect(message).toContain(name);
    }
    expect(message).not.toContain('w'.repeat(32));
  });
});

describe('loadConfig: adapters outside production', () => {
  it('lets any port be switched off, and the webhook be used', () => {
    const config = loadConfig({
      env: {
        NODE_ENV: 'development',
        LLM_ADAPTER: 'off',
        NOTIFY_ADAPTER: 'webhook',
        NOTIFY_WEBHOOK_URL: 'http://relay.example.test/n',
        NOTIFY_WEBHOOK_SECRET: 'w'.repeat(32),
      },
      envFiles: [],
    });
    expect(config.adapters.llm).toBe('off');
    expect(config.adapters.notify).toBe('webhook');
  });
});

describe('loadConfig: connecting an AI assistant', () => {
  it('is on with sensible limits, and shares no Gmail text until someone decides to', () => {
    const { mcp } = loadConfig({ env: { NODE_ENV: 'development' }, envFiles: [] });
    expect(mcp).toEqual({
      isEnabled: true,
      callsPerMinute: 60,
      callsPerDay: 1000,
      shareGmailText: false,
    });
  });

  it('can be switched off, and refuses a limit that is not a number', () => {
    const env = { NODE_ENV: 'development' };
    expect(loadConfig({ env: { ...env, MCP_ENABLED: '0' }, envFiles: [] }).mcp.isEnabled).toBe(
      false,
    );
    expect(() =>
      loadConfig({ env: { ...env, MCP_CALLS_PER_MINUTE: 'many' }, envFiles: [] }),
    ).toThrow(ConfigError);
  });
});
