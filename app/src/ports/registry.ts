import { readFileSync } from 'node:fs';
import { z } from 'zod';
import { HunterEmailFinder } from '@/adapters/email-finder/hunter';
import { FakeEmailFinder } from '@/adapters/fakes/fake-email-finder';
import { FakeJobFeed } from '@/adapters/fakes/fake-job-feed';
import { FakeLlm } from '@/adapters/fakes/fake-llm';
import { FakeMail } from '@/adapters/fakes/fake-mail';
import { FakeWebResearch, type FakeWebPage } from '@/adapters/fakes/fake-web-research';
import { FakeWebSearch } from '@/adapters/fakes/fake-web-search';
import { DevMailboxMail } from '@/adapters/mail/dev-mailbox';
import { GmailMail } from '@/adapters/mail/gmail';
import { DbSendAttempts } from '@/adapters/mail/send-attempts';
import { DevMailboxNotify } from '@/adapters/notify/dev-mailbox';
import { InvitedOnlyNotify } from '@/adapters/notify/invited-only';
import { ResendNotify } from '@/adapters/notify/resend';
import { WebhookNotify } from '@/adapters/notify/webhook';
import { OffLlm, offPort } from '@/adapters/off';
import { NoPayData } from '@/adapters/pay-data/none';
import { DevPayments } from '@/adapters/payments/dev-payments';
import { DevPayouts } from '@/adapters/payouts/dev-payouts';
import { RazorpayPayments } from '@/adapters/payments/razorpay';
import { LocalStorage } from '@/adapters/storage/local-storage';
import { LiveJobFeed } from '@/adapters/job-feed/live';
import { ClaudeLlm } from '@/adapters/llm/claude';
import { GeminiLlm } from '@/adapters/llm/gemini';
import { LiveWebResearch } from '@/adapters/web-research/live';
import { ClaudeWebSearch } from '@/adapters/web-search/claude';
import { getConfig, type Config } from '@/lib/config';
import { getLogger } from '@/lib/logger';
import { DailyBudget } from '@/modules/ai-spend';
import { MonthlyCredits } from '@/modules/finder-credits';
import { accessTokenFor, markRefused } from '@/modules/mailbox';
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

const webFixturesSchema = z.record(
  z.string(),
  z.strictObject({
    title: z.string().nullable().optional(),
    text: z.string(),
    links: z.array(z.string()).optional(),
    emails: z.array(z.string()).optional(),
    url: z.string().optional(),
  }),
);

/** Pages for the fake web reader: a JSON object keyed by address. */
function readWebFixtures(file: string | undefined): Record<string, FakeWebPage> {
  if (!file) return {};
  const parsed = webFixturesSchema.safeParse(JSON.parse(readFileSync(file, 'utf8')));
  if (!parsed.success) {
    throw new Error(
      'FAKE_WEB_FIXTURES must hold a JSON object of pages ({ text, title?, links?, emails? }) keyed by address.',
    );
  }
  return Object.fromEntries(
    Object.entries(parsed.data).map(([url, page]) => [
      url,
      {
        text: page.text,
        ...(page.title !== undefined ? { title: page.title } : {}),
        ...(page.links ? { links: page.links } : {}),
        ...(page.emails ? { emails: page.emails } : {}),
        ...(page.url ? { url: page.url } : {}),
      },
    ]),
  );
}

function buildGemini(config: Config): GeminiLlm {
  return new GeminiLlm({
    // loadConfig refuses the adapters that use Gemini without a key.
    apiKey: config.geminiApiKey ?? '',
    fastModel: config.gemini.fastModel,
    qualityModel: config.gemini.qualityModel,
    timeoutMs: config.gemini.timeoutMs,
    logger: getLogger().child({ adapter: 'gemini' }),
  });
}

/**
 * Chooses one adapter per port from configuration. Which adapters production may run
 * is decided in `loadConfig`: stand-ins are refused there, and a port left unset is "off". To add a real adapter: write it in
 * `src/adapters/`, add its name to the matching enum in `src/lib/config.ts`, and add a
 * case here. The `satisfies never` lines make the compiler flag a missing case.
 */
export function buildPorts(config: Config): Ports {
  const { adapters } = config;
  const spend = new DailyBudget(config.aiDollarsPerDay);
  return {
    llm: ((name) => {
      switch (name) {
        case 'fake':
          return new FakeLlm({ fixtures: readFixtures(config.fakeLlmFixtures) });
        case 'gemini':
          return buildGemini(config);
        case 'claude':
          return new ClaudeLlm({
            // loadConfig refuses LLM_ADAPTER=claude without both keys.
            apiKey: config.anthropicApiKey ?? '',
            fastModel: config.claude.fastModel,
            qualityModel: config.claude.qualityModel,
            timeoutMs: config.claude.timeoutMs,
            audio: buildGemini(config),
            spend,
            logger: getLogger().child({ adapter: 'claude' }),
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
          return new LiveJobFeed({ isSmartRecruitersOn: getConfig().isSmartRecruitersOn });
        case 'off':
          return offPort<Ports['jobFeed']>('job feed');
        default:
          throw new Error(`Unknown job feed adapter: ${String(name satisfies never)}`);
      }
    })(adapters.jobFeed),
    webResearch: ((name) => {
      switch (name) {
        case 'fake':
          return new FakeWebResearch({ pages: readWebFixtures(config.fakeWebFixtures) });
        case 'live':
          return new LiveWebResearch();
        case 'off':
          return offPort<Ports['webResearch']>('web research');
        default:
          throw new Error(`Unknown web research adapter: ${String(name satisfies never)}`);
      }
    })(adapters.webResearch),
    webSearch: ((name) => {
      switch (name) {
        case 'fake':
          return new FakeWebSearch(readFixtures(config.fakeLlmFixtures));
        case 'claude':
          return new ClaudeWebSearch({
            // loadConfig refuses this adapter without the key.
            apiKey: config.anthropicApiKey ?? '',
            // Finding and reporting facts: the low-cost model reads the many pages.
            model: config.claude.fastModel,
            spend,
            logger: getLogger().child({ adapter: 'claude-search' }),
          });
        case 'off':
          return offPort<Ports['webSearch']>('web search');
        default:
          throw new Error(`Unknown web search adapter: ${String(name satisfies never)}`);
      }
    })(adapters.webSearch),
    mail: ((name) => {
      switch (name) {
        case 'dev':
          return new DevMailboxMail();
        case 'gmail':
          // The candidate's own connection, shared by the web server and the worker.
          return new GmailMail({
            accessTokenFor,
            onRefused: markRefused,
            // loadConfig refuses MAIL_ADAPTER=gmail without a Google client.
            ...(config.google ? { baseUrl: config.google.endpoints.gmail } : {}),
            attempts: new DbSendAttempts(),
            messageIdSecret: config.authSecret,
          });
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
        case 'hunter':
          return new HunterEmailFinder({
            // loadConfig refuses this adapter without the key.
            apiKey: config.hunterApiKey ?? '',
            credits: new MonthlyCredits(config.emailFinderCreditsPerMonth),
            logger: getLogger().child({ adapter: 'hunter' }),
          });
        case 'off':
          return offPort<Ports['emailFinder']>('email finder');
        default:
          throw new Error(`Unknown email finder adapter: ${String(name satisfies never)}`);
      }
    })(adapters.emailFinder),
    payments: ((name) => {
      switch (name) {
        case 'fake':
          return new DevPayments();
        case 'razorpay':
          return new RazorpayPayments({
            // loadConfig refuses this adapter without its keys.
            keyId: config.razorpay?.keyId ?? '',
            keySecret: config.razorpay?.keySecret ?? '',
            webhookSecret: config.razorpay?.webhookSecret,
            merchantName: config.appName,
            logger: getLogger().child({ adapter: 'razorpay' }),
          });
        case 'off':
          return offPort<Ports['payments']>('payments');
        default:
          throw new Error(`Unknown payments adapter: ${String(name satisfies never)}`);
      }
    })(adapters.payments),
    payouts: ((name) => {
      switch (name) {
        case 'fake':
          return new DevPayouts();
        case 'off':
          return offPort<Ports['payouts']>('payouts');
        default:
          throw new Error(`Unknown payouts adapter: ${String(name satisfies never)}`);
      }
    })(adapters.payouts),
    // No licensed pay source exists yet. A real one gets a name in config and a case here.
    payData: new NoPayData(),
    storage: ((name) => {
      switch (name) {
        case 'local':
          return new LocalStorage(config.storageDir);
        default:
          throw new Error(`Unknown storage adapter: ${String(name satisfies never)}`);
      }
    })(adapters.storage),
    notify: chooseNotify(config),
  };
}

function chooseNotify(config: Config): Ports['notify'] {
  const adapter = ((name) => {
    switch (name) {
      case 'dev':
        return new DevMailboxNotify();
      case 'webhook':
        // loadConfig refuses NOTIFY_ADAPTER=webhook without both values.
        return new WebhookNotify({
          url: config.notifyWebhook?.url ?? '',
          secret: config.notifyWebhook?.secret ?? '',
        });
      case 'resend':
        // loadConfig refuses NOTIFY_ADAPTER=resend without both values.
        return new ResendNotify({
          apiKey: config.resend?.apiKey ?? '',
          from: config.resend?.from ?? '',
        });
      default:
        throw new Error(`Unknown notify adapter: ${String(name satisfies never)}`);
    }
  })(config.adapters.notify);
  // While Rolish is private, no email of ours reaches anyone who is not invited.
  return config.invitedEmails ? new InvitedOnlyNotify(adapter, config.invitedEmails) : adapter;
}

const holder = globalThis as typeof globalThis & { __rolishPorts?: Ports };
let overrides: Partial<Ports> = {};

/** The adapters in use. Services take what they need from here. */
export function getPorts(): Ports {
  holder.__rolishPorts ??= buildPorts(getConfig());
  return Object.keys(overrides).length
    ? { ...holder.__rolishPorts, ...overrides }
    : holder.__rolishPorts;
}

/** Test hook: replace some ports until `resetPorts()`. */
export function overridePorts(replacements: Partial<Ports>): void {
  overrides = { ...overrides, ...replacements };
}

/** Test hook: drop overrides and rebuild from configuration on next use. */
export function resetPorts(): void {
  overrides = {};
  holder.__rolishPorts = undefined;
}
