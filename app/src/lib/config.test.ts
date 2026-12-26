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
      emailFinder: 'fake',
      payments: 'fake',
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
      timeoutMs: 60_000,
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
      emailFinder: 'off',
      payments: 'off',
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
    expect(production({ MAIL_ADAPTER: 'gmail' }).adapters.mail).toBe('gmail');
    expect(production().adapters.mail).toBe('off');
  });

  it('reads how often the worker looks for due follow-ups and new replies', () => {
    expect(production().outreachTickSeconds).toBe(300);
    expect(production({ OUTREACH_TICK_SECONDS: '5' }).outreachTickSeconds).toBe(5);
    expect(messageOf({ OUTREACH_TICK_SECONDS: '0' })).toMatch(/OUTREACH_TICK_SECONDS/);
  });

  it('accepts the real job boards', () => {
    expect(production({ JOB_FEED_ADAPTER: 'live' }).adapters.jobFeed).toBe('live');
  });

  it('accepts the real web reader, and switches it off on request', () => {
    expect(production({ WEB_RESEARCH_ADAPTER: 'live' }).adapters.webResearch).toBe('live');
    expect(production({ WEB_RESEARCH_ADAPTER: 'off' }).adapters.webResearch).toBe('off');
  });

  it('accepts the real AI adapter', () => {
    const config = production({ LLM_ADAPTER: 'gemini', GEMINI_API_KEY: 'k-123456789' });
    expect(config.adapters.llm).toBe('gemini');
  });

  it('refuses development tools', () => {
    expect(messageOf({ DEV_TOOLS: '1' })).toMatch(/DEV_TOOLS/);
    expect(production({ DEV_TOOLS: '0' }).devToolsEnabled).toBe(false);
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
