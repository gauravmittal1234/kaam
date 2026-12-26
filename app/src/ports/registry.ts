import { readFileSync } from 'node:fs';
import { FakeEmailFinder } from '@/adapters/fakes/fake-email-finder';
import { FakeJobFeed } from '@/adapters/fakes/fake-job-feed';
import { FakeLlm } from '@/adapters/fakes/fake-llm';
import { FakeMail } from '@/adapters/fakes/fake-mail';
import { FakePayments } from '@/adapters/fakes/fake-payments';
import { DevMailboxNotify } from '@/adapters/notify/dev-mailbox';
import { WebhookNotify } from '@/adapters/notify/webhook';
import { OffLlm, offPort } from '@/adapters/off';
import { LocalStorage } from '@/adapters/storage/local-storage';
import { LiveJobFeed } from '@/adapters/job-feed/live';
import { GeminiLlm } from '@/adapters/llm/gemini';
import { getConfig, type Config } from '@/lib/config';
import { getLogger } from '@/lib/logger';
import type { Ports } from './index';

/** Canned answers for the fake AI: a JSON object keyed by task name. */
function readFixtures(file: string | undefined): Record<string, unknown> {
  if (!file) return {};
  const parsed: unknown = JSON.parse(readFileSync(file, 'utf8'));
  if (parsed === null || typeof parsed !== 'object' || Array.isArray(parsed)) {
    throw new Error('FAKE_LLM_FIXTURES must hold a JSON object keyed by task name.');
  }
  return parsed as Record<string, unknown>;
}

/**
 * Chooses one adapter per port from configuration. Which adapters production may run
 * is decided in `loadConfig`: stand-ins are refused there, and a port left unset is "off". To add a real adapter: write it in
 * `src/adapters/`, add its name to the matching enum in `src/lib/config.ts`, and add a
 * case here. The `satisfies never` lines make the compiler flag a missing case.
 */
export function buildPorts(config: Config): Ports {
  const { adapters } = config;
  return {
    llm: ((name) => {
      switch (name) {
        case 'fake':
          return new FakeLlm({ fixtures: readFixtures(config.fakeLlmFixtures) });
        case 'gemini':
          return new GeminiLlm({
            // loadConfig refuses LLM_ADAPTER=gemini without a key.
            apiKey: config.geminiApiKey ?? '',
            fastModel: config.gemini.fastModel,
            qualityModel: config.gemini.qualityModel,
            timeoutMs: config.gemini.timeoutMs,
            logger: getLogger().child({ adapter: 'gemini' }),
          });
        case 'off':
          return new OffLlm();
        default:
          throw new Error(`Unknown LLM adapter: ${String(name satisfies never)}`);
      }
    })(adapters.llm),
    jobFeed: ((name) => {
      switch (name) {
        case 'fake':
          return new FakeJobFeed();
        case 'live':
          return new LiveJobFeed();
        case 'off':
          return offPort<Ports['jobFeed']>('job feed');
        default:
          throw new Error(`Unknown job feed adapter: ${String(name satisfies never)}`);
      }
    })(adapters.jobFeed),
    mail: ((name) => {
      switch (name) {
        case 'fake':
          return new FakeMail();
        case 'off':
          return offPort<Ports['mail']>('mail');
        default:
          throw new Error(`Unknown mail adapter: ${String(name satisfies never)}`);
      }
    })(adapters.mail),
    emailFinder: ((name) => {
      switch (name) {
        case 'fake':
          return new FakeEmailFinder();
        case 'off':
          return offPort<Ports['emailFinder']>('email finder');
        default:
          throw new Error(`Unknown email finder adapter: ${String(name satisfies never)}`);
      }
    })(adapters.emailFinder),
    payments: ((name) => {
      switch (name) {
        case 'fake':
          return new FakePayments();
        case 'off':
          return offPort<Ports['payments']>('payments');
        default:
          throw new Error(`Unknown payments adapter: ${String(name satisfies never)}`);
      }
    })(adapters.payments),
    storage: ((name) => {
      switch (name) {
        case 'local':
          return new LocalStorage(config.storageDir);
        default:
          throw new Error(`Unknown storage adapter: ${String(name satisfies never)}`);
      }
    })(adapters.storage),
    notify: ((name) => {
      switch (name) {
        case 'dev':
          return new DevMailboxNotify();
        case 'webhook':
          // loadConfig refuses NOTIFY_ADAPTER=webhook without both values.
          return new WebhookNotify({
            url: config.notifyWebhook?.url ?? '',
            secret: config.notifyWebhook?.secret ?? '',
          });
        default:
          throw new Error(`Unknown notify adapter: ${String(name satisfies never)}`);
      }
    })(adapters.notify),
  };
}

const holder = globalThis as typeof globalThis & { __kaamPorts?: Ports };
let overrides: Partial<Ports> = {};

/** The adapters in use. Services take what they need from here. */
export function getPorts(): Ports {
  holder.__kaamPorts ??= buildPorts(getConfig());
  return Object.keys(overrides).length
    ? { ...holder.__kaamPorts, ...overrides }
    : holder.__kaamPorts;
}

/** Test hook: replace some ports until `resetPorts()`. */
export function overridePorts(replacements: Partial<Ports>): void {
  overrides = { ...overrides, ...replacements };
}

/** Test hook: drop overrides and rebuild from configuration on next use. */
export function resetPorts(): void {
  overrides = {};
  holder.__kaamPorts = undefined;
}
