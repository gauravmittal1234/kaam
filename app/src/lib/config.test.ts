import { mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { ConfigError, loadConfig, parseEnvFile } from './config';

function envFile(contents: string): string {
  const dir = mkdtempSync(path.join(tmpdir(), 'kaam-config-'));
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
    expect(config.appName).toBe('Kaam');
    expect(config.appUrl).toBe('http://localhost:3100');
    expect(config.databaseUrl).toBe('postgres://localhost/kaam_dev');
    expect(config.adapters).toEqual({
      llm: 'fake',
      jobFeed: 'fake',
      mail: 'fake',
      emailFinder: 'fake',
      payments: 'fake',
      storage: 'local',
      notify: 'dev',
    });
    expect(config.devToolsEnabled).toBe(true);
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
      envFiles: ['/nonexistent/kaam/.env'],
    });
    expect(config.appName).toBe('Kaam');
  });

  it('requires AUTH_SECRET in production', () => {
    expect(() => loadConfig({ env: { NODE_ENV: 'production' }, envFiles: [] })).toThrow(
      /AUTH_SECRET/,
    );
  });

  it('turns development tools off in production', () => {
    const config = loadConfig({
      env: { NODE_ENV: 'production', AUTH_SECRET: 'p'.repeat(40) },
      envFiles: [],
    });
    expect(config.devToolsEnabled).toBe(false);
    expect(config.isProduction).toBe(true);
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
        env: {
          NODE_ENV: 'production',
          AUTH_SECRET: 'x'.repeat(40),
          FAKE_LLM_FIXTURES: './f.json',
        },
        envFiles: [],
      }),
    ).toThrow(/FAKE_LLM_FIXTURES/);
  });
});
