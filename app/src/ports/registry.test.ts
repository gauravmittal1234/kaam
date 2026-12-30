import { mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { FakeLlm } from '@/adapters/fakes/fake-llm';
import { FakeWebResearch } from '@/adapters/fakes/fake-web-research';
import { ClaudeWebSearch } from '@/adapters/web-search/claude';
import { ClaudeLlm } from '@/adapters/llm/claude';
import { GeminiLlm } from '@/adapters/llm/gemini';
import { DevMailboxMail } from '@/adapters/mail/dev-mailbox';
import { GmailMail } from '@/adapters/mail/gmail';
import { MailNotConnectedError } from '@/ports/mail';
import { DevMailboxNotify } from '@/adapters/notify/dev-mailbox';
import { ResendNotify } from '@/adapters/notify/resend';
import { WebhookNotify } from '@/adapters/notify/webhook';
import { LocalStorage } from '@/adapters/storage/local-storage';
import { HunterEmailFinder } from '@/adapters/email-finder/hunter';
import { LiveWebResearch } from '@/adapters/web-research/live';
import { loadConfig } from '@/lib/config';
import { PRODUCTION_ENV } from '@/test/config';
import { buildPorts, getPorts, overridePorts, resetPorts } from './registry';

afterEach(() => resetPorts());

describe('ports registry', () => {
  it('builds the default adapters from configuration', () => {
    const ports = buildPorts(loadConfig({ env: { NODE_ENV: 'test' }, envFiles: [] }));
    expect(ports.notify).toBeInstanceOf(DevMailboxNotify);
    expect(ports.storage).toBeInstanceOf(LocalStorage);
    expect(Object.keys(ports).sort()).toEqual(
      [
        'emailFinder',
        'jobFeed',
        'llm',
        'mail',
        'notify',
        'payData',
        'payments',
        'payouts',
        'storage',
        'webResearch',
        'webSearch',
      ].sort(),
    );
  });

  it('builds the Gemini or Claude adapter when asked, and the fake by default', () => {
    const gemini = buildPorts(
      loadConfig({
        env: { NODE_ENV: 'test', LLM_ADAPTER: 'gemini', GEMINI_API_KEY: 'k-123456789' },
        envFiles: [],
      }),
    );
    expect(gemini.llm).toBeInstanceOf(GeminiLlm);
    const claude = buildPorts(
      loadConfig({
        env: {
          NODE_ENV: 'test',
          LLM_ADAPTER: 'claude',
          ANTHROPIC_API_KEY: 'k-123456789',
          GEMINI_API_KEY: 'k-123456789',
        },
        envFiles: [],
      }),
    );
    expect(claude.llm).toBeInstanceOf(ClaudeLlm);
    expect(claude.webSearch).toBeInstanceOf(ClaudeWebSearch);
    const fake = buildPorts(loadConfig({ env: { NODE_ENV: 'test' }, envFiles: [] }));
    expect(fake.llm).toBeInstanceOf(FakeLlm);
  });

  it('builds the Hunter email finder when asked', () => {
    const ports = buildPorts(
      loadConfig({
        env: { NODE_ENV: 'test', EMAIL_FINDER_ADAPTER: 'hunter', HUNTER_API_KEY: 'k-123456789' },
        envFiles: [],
      }),
    );
    expect(ports.emailFinder).toBeInstanceOf(HunterEmailFinder);
  });

  it('gives the fake AI its canned answers from the fixtures file', async () => {
    const file = path.join(mkdtempSync(path.join(tmpdir(), 'rolish-fx-')), 'llm.json');
    writeFileSync(file, JSON.stringify({ greet: 'hello' }));
    const ports = buildPorts(
      loadConfig({ env: { NODE_ENV: 'test', FAKE_LLM_FIXTURES: file }, envFiles: [] }),
    );
    expect(await ports.llm.generateText({ task: 'greet', prompt: 'p' })).toBe('hello');
  });

  it('builds the web reader: fake by default, live when asked, off in production', async () => {
    const fake = buildPorts(loadConfig({ env: { NODE_ENV: 'test' }, envFiles: [] }));
    expect(fake.webResearch).toBeInstanceOf(FakeWebResearch);
    const live = buildPorts(
      loadConfig({ env: { NODE_ENV: 'test', WEB_RESEARCH_ADAPTER: 'live' }, envFiles: [] }),
    );
    expect(live.webResearch).toBeInstanceOf(LiveWebResearch);
    const off = buildPorts(loadConfig({ env: PRODUCTION_ENV, envFiles: [] }));
    await expect(
      off.webResearch.fetchPage({
        url: 'https://lantern.example/',
        allowedDomain: 'lantern.example',
      }),
    ).rejects.toThrow(/switched off/);
  });

  it('gives the fake web reader its pages from the fixtures file', async () => {
    const dir = mkdtempSync(path.join(tmpdir(), 'rolish-web-'));
    const file = path.join(dir, 'web.json');
    writeFileSync(
      file,
      JSON.stringify({
        'https://lantern.example/': { title: 'Lantern', text: 'Home', links: [], emails: [] },
      }),
    );
    const ports = buildPorts(
      loadConfig({ env: { NODE_ENV: 'test', FAKE_WEB_FIXTURES: file }, envFiles: [] }),
    );
    await expect(
      ports.webResearch.fetchPage({
        url: 'https://lantern.example/',
        allowedDomain: 'lantern.example',
      }),
    ).resolves.toMatchObject({ title: 'Lantern', text: 'Home' });

    const bad = path.join(dir, 'bad.json');
    writeFileSync(bad, JSON.stringify({ 'https://lantern.example/': { title: 'No text' } }));
    expect(() =>
      buildPorts(loadConfig({ env: { NODE_ENV: 'test', FAKE_WEB_FIXTURES: bad }, envFiles: [] })),
    ).toThrow(/FAKE_WEB_FIXTURES/);
  });

  it('builds switched-off ports that refuse every call, and the webhook notifier', async () => {
    const ports = buildPorts(loadConfig({ env: PRODUCTION_ENV, envFiles: [] }));
    expect(ports.notify).toBeInstanceOf(WebhookNotify);
    const resend = {
      NOTIFY_ADAPTER: 'resend',
      RESEND_API_KEY: 're_not_a_real_key',
      NOTIFY_FROM: 'Rolish <hello@mail.rolish.example>',
    };
    const other = buildPorts(loadConfig({ env: { ...PRODUCTION_ENV, ...resend }, envFiles: [] }));
    expect(other.notify).toBeInstanceOf(ResendNotify);
    expect(ports.llm).not.toBeInstanceOf(FakeLlm);
    await expect(ports.llm.generateText({ prompt: 'p' })).rejects.toMatchObject({
      name: 'LlmError',
      kind: 'not_supported',
    });
    await expect(ports.mail.send({} as never)).rejects.toThrow(/switched off/);
    expect(() => ports.payments).not.toThrow();
  });

  it('uses the development mailbox for candidate mail by default, and Gmail refuses until a mailbox is connected', async () => {
    const dev = buildPorts(loadConfig({ env: { NODE_ENV: 'test' }, envFiles: [] }));
    expect(dev.mail).toBeInstanceOf(DevMailboxMail);
    const gmail = buildPorts(
      loadConfig({
        env: {
          NODE_ENV: 'test',
          MAIL_ADAPTER: 'gmail',
          GOOGLE_CLIENT_ID: 'fake-client',
          GOOGLE_CLIENT_SECRET: 'fake-client-secret',
        },
        envFiles: [],
      }),
    );
    expect(gmail.mail).toBeInstanceOf(GmailMail);
    await expect(
      gmail.mail.listThreadReplies({ accountId: 1, threadId: 'abc' }),
    ).rejects.toBeInstanceOf(MailNotConnectedError);
  });

  it('returns the same set on every call', () => {
    expect(getPorts()).toBe(getPorts());
  });

  it('lets a test swap one port and puts it back on reset', async () => {
    const sent: string[] = [];
    overridePorts({ notify: { send: async (notice) => void sent.push(notice.subject) } });
    await getPorts().notify.send({
      channel: 'email',
      to: 'a@example.test',
      subject: 'hi',
      body: '-',
    });
    expect(sent).toEqual(['hi']);
    resetPorts();
    expect(getPorts().notify).toBeInstanceOf(DevMailboxNotify);
  });
});
