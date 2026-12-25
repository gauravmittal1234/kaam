import { FakeEmailFinder } from '@/adapters/fakes/fake-email-finder';
import { FakeJobFeed } from '@/adapters/fakes/fake-job-feed';
import { FakeLlm } from '@/adapters/fakes/fake-llm';
import { FakeMail } from '@/adapters/fakes/fake-mail';
import { FakePayments } from '@/adapters/fakes/fake-payments';
import { DevMailboxNotify } from '@/adapters/notify/dev-mailbox';
import { LocalStorage } from '@/adapters/storage/local-storage';
import { getConfig, type Config } from '@/lib/config';
import type { Ports } from './index';

/**
 * Chooses one adapter per port from configuration. To add a real adapter: write it in
 * `src/adapters/`, add its name to the matching enum in `src/lib/config.ts`, and add a
 * case here. The `satisfies never` lines make the compiler flag a missing case.
 */
export function buildPorts(config: Config): Ports {
  const { adapters } = config;
  return {
    llm: ((name) => {
      switch (name) {
        case 'fake':
          return new FakeLlm();
        default:
          throw new Error(`Unknown LLM adapter: ${String(name satisfies never)}`);
      }
    })(adapters.llm),
    jobFeed: ((name) => {
      switch (name) {
        case 'fake':
          return new FakeJobFeed();
        default:
          throw new Error(`Unknown job feed adapter: ${String(name satisfies never)}`);
      }
    })(adapters.jobFeed),
    mail: ((name) => {
      switch (name) {
        case 'fake':
          return new FakeMail();
        default:
          throw new Error(`Unknown mail adapter: ${String(name satisfies never)}`);
      }
    })(adapters.mail),
    emailFinder: ((name) => {
      switch (name) {
        case 'fake':
          return new FakeEmailFinder();
        default:
          throw new Error(`Unknown email finder adapter: ${String(name satisfies never)}`);
      }
    })(adapters.emailFinder),
    payments: ((name) => {
      switch (name) {
        case 'fake':
          return new FakePayments();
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
