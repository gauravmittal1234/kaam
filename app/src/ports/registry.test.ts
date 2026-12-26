import { mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { FakeLlm } from '@/adapters/fakes/fake-llm';
import { GeminiLlm } from '@/adapters/llm/gemini';
import { DevMailboxNotify } from '@/adapters/notify/dev-mailbox';
import { WebhookNotify } from '@/adapters/notify/webhook';
import { LocalStorage } from '@/adapters/storage/local-storage';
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
      ['emailFinder', 'jobFeed', 'llm', 'mail', 'notify', 'payments', 'storage'].sort(),
    );
  });

  it('builds the Gemini adapter when asked, and the fake by default', () => {
    const gemini = buildPorts(
      loadConfig({
        env: { NODE_ENV: 'test', LLM_ADAPTER: 'gemini', GEMINI_API_KEY: 'k-123456789' },
        envFiles: [],
      }),
    );
    expect(gemini.llm).toBeInstanceOf(GeminiLlm);
    const fake = buildPorts(loadConfig({ env: { NODE_ENV: 'test' }, envFiles: [] }));
    expect(fake.llm).toBeInstanceOf(FakeLlm);
  });

  it('gives the fake AI its canned answers from the fixtures file', async () => {
    const file = path.join(mkdtempSync(path.join(tmpdir(), 'kaam-fx-')), 'llm.json');
    writeFileSync(file, JSON.stringify({ greet: 'hello' }));
    const ports = buildPorts(
      loadConfig({ env: { NODE_ENV: 'test', FAKE_LLM_FIXTURES: file }, envFiles: [] }),
    );
    expect(await ports.llm.generateText({ task: 'greet', prompt: 'p' })).toBe('hello');
  });

  it('builds switched-off ports that refuse every call, and the webhook notifier', async () => {
    const ports = buildPorts(loadConfig({ env: PRODUCTION_ENV, envFiles: [] }));
    expect(ports.notify).toBeInstanceOf(WebhookNotify);
    expect(ports.llm).not.toBeInstanceOf(FakeLlm);
    await expect(ports.llm.generateText({ prompt: 'p' })).rejects.toMatchObject({
      name: 'LlmError',
      kind: 'not_supported',
    });
    await expect(ports.mail.send({} as never)).rejects.toThrow(/switched off/);
    expect(() => ports.payments).not.toThrow();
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
