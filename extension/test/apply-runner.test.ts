import { beforeEach, describe, expect, it, vi } from 'vitest';
import { PanelApiError } from '../panel/api';
import { ApplyApi, listResponseSchema, type SiteRow } from '../panel/apply/api';
import {
  RUNNER_SITES,
  type NextTask,
  type Report,
  type RestoreReport,
  type RestoreTask,
  type RunnerSite,
} from '../panel/apply/contract';
import { PROFILE_URL } from '../panel/apply/resume-page';
import { Runner, type Entered } from '../panel/apply/runner';
import { isOnSite } from '../panel/apply/sites';
import { KEYS, LIMITS, type Past, type Run } from '../panel/apply/state';

const START = Date.parse('2026-12-30T10:00:00Z');
const MINUTE = 60_000;
const task = (id = 7, more: Partial<NextTask> = {}): NextTask => ({
  id,
  site: 'greenhouse',
  url: `https://job-boards.greenhouse.io/brindlecart/jobs/${id}`,
  title: 'Senior Product Manager',
  company: 'Brindlecart',
  resume: { name: 'Meera-Sample.pdf', url: 'https://rolish.example/api/panel/apply/7/resume' },
  fields: { fullName: 'Meera Sample' },
  answers: [],
  leaseUntil: new Date(START + 10 * MINUTE).toISOString(),
  mayPress: true,
  resumed: false,
  profileResume: null,
  ...more,
});

let now = START;
let kept: Map<string, unknown>;
let queue: NextTask[];
let reports: [number, Report][];
let refuse: ((report: Report) => Error | null) | null;
let isTabOpen: boolean;
let entered: Entered;
/** On in Rolish, allowed in Chrome, and all for today. */
let on: RunnerSite[];
let full: RunnerSite[];
let allowed: RunnerSite[];
let landed: RunnerSite | null;
/** What Rolish says still needs them, and the resume that has to go on their profile. */
let settled: number[];
/** Reported so, and not answered or stopped in Rolish since. */
const waiting = () => {
  const last = new Map(reports.map(([id, { state }]) => [id, state]));
  return [...last]
    .filter(([id, state]) => state === 'needs_you' && !settled.includes(id))
    .map(([id]) => id);
};
let usual: RestoreTask | null;
let backState: 'held' | 'due';
let restored: RestoreReport[];
let runner: Runner;
const browser = {
  open: vi.fn(async (_url: string) => 41),
  front: vi.fn(async () => undefined),
  enter: vi.fn(async () => entered),
  halt: vi.fn(async () => undefined),
  again: vi.fn(async () => true),
  reload: vi.fn(async (_tabId: number) => undefined),
  go: vi.fn(async (_tabId: number, _url: string) => undefined),
  siteAt: vi.fn(async () => landed),
  isOpen: async () => isTabOpen,
};
const rolish = {
  list: async () => ({
    needsYou: waiting().map((id) => ({
      ...{ id, site: 'naukri' as const, title: '', company: '', questions: [] },
      reason: 'send' as const,
    })),
    sites: RUNNER_SITES.map((site) => ({
      ...{ site, isOn: on.includes(site), mayPress: site !== 'indeed', perDay: 15, usedToday: 0 },
      stopped: on.includes(site) ? (full.includes(site) ? ('limit' as const) : null) : 'off',
    })) as SiteRow[],
    restore: usual && { site: 'naukri' as const, purpose: usual.purpose, state: backState },
  }),
  next: vi.fn(async (_sites: RunnerSite[]) => {
    if (usual && backState === 'due') return { task: null, restore: usual };
    return { task: queue.shift() ?? null, restore: null };
  }),
  reportRestore: vi.fn(async (report: RestoreReport) => {
    restored.push(report);
    usual = null;
  }),
  report: vi.fn(async (id: number, report: Report) => {
    const error = refuse?.(report);
    if (error) throw error;
    reports.push([id, report]);
    // Rolish switches a site off when it hears that.
    if (report.state === 'needs_you' && report.reason === 'blocked') {
      on = on.filter((site) => site !== 'greenhouse');
    }
  }),
  pdf: async () => 'JVBERi0=',
};
/** A worker that Chrome has just started: it knows only what is in the store. */
const wakeUp = () =>
  new Runner(
    rolish,
    browser,
    {
      get: async <T>(key: string) => structuredClone((kept.get(key) as T | undefined) ?? null),
      set: async (key, value) => {
        if (value === null) kept.delete(key);
        else kept.set(key, structuredClone(value));
      },
    },
    async () => allowed,
    () => now,
  );
const run = () => kept.get(KEYS.run) as Run | undefined;
const past = () => (kept.get(KEYS.past) as Past[] | undefined) ?? [];
const states = () => reports.map(([, { state }]) => state);
const hello = { kind: 'apply:hello' } as const;
const ready = { kind: 'apply:ready' } as const;

beforeEach(() => {
  now = START;
  kept = new Map();
  queue = [task()];
  reports = [];
  refuse = null;
  isTabOpen = true;
  entered = 'in';
  on = ['greenhouse'];
  full = [];
  allowed = [...RUNNER_SITES];
  landed = null;
  settled = [];
  usual = null;
  backState = 'due';
  restored = [];
  vi.clearAllMocks();
  runner = wakeUp();
});
const fillIn = async () => {
  await runner.wake();
  await runner.loaded(41);
  return runner.hear(41, hello);
};

describe('one application', () => {
  it('from the queue to the confirmation', async () => {
    expect(await fillIn()).toMatchObject({ do: 'fill', site: 'greenhouse' });
    expect(browser.open).toHaveBeenCalledWith(task().url);
    expect(reports).toEqual([]);
    expect(await runner.hear(41, ready)).toMatchObject({ do: 'press' });
    expect(states()).toEqual(['submitting']);
    await runner.hear(41, { kind: 'apply:confirmed', proof: 'Thank you for applying' });
    expect(reports.at(-1)).toEqual([7, { state: 'applied', proof: 'Thank you for applying' }]);
    expect(run()).toBeUndefined();
    expect(past()[0]).toMatchObject({ id: 7, state: 'applied' });
    expect(kept.get(KEYS.gone)).toEqual({});
  });

  it('is the only one at a time, and the next follows by itself', async () => {
    queue = [task(7), task(8)];
    await fillIn();
    await Promise.all([runner.wake(), runner.go(), runner.wake()]);
    expect(browser.open).toHaveBeenCalledTimes(1);
    await runner.hear(41, ready);
    await runner.hear(41, { kind: 'apply:confirmed', proof: 'Yes' });
    expect(browser.open).toHaveBeenCalledTimes(2);
    expect(run()?.task.id).toBe(8);
  });

  it('nothing is asked for with no site on, after Stop, or every minute', async () => {
    on = [];
    await runner.wake();
    expect(rolish.next).not.toHaveBeenCalled();
    on = ['greenhouse'];
    await runner.stop();
    await runner.wake();
    expect(rolish.next).not.toHaveBeenCalled();
    queue = [];
    await runner.go();
    await runner.wake();
    expect(rolish.next).toHaveBeenCalledTimes(1);
    now += LIMITS.idle;
    await runner.wake();
    expect(rolish.next).toHaveBeenCalledTimes(2);
  });

  it('never opens an address that is not on its site', async () => {
    queue = [task(7, { url: 'https://greenhouse.io.example/jobs/7' })];
    await runner.wake();
    expect(browser.open).not.toHaveBeenCalled();
    expect(reports).toEqual([[7, { state: 'needs_you', reason: 'other_site' }]]);
    expect(isOnSite('naukri', 'https://www.naukri.com/job-listings-x-1')).toBe(true);
    expect(isOnSite('naukri', 'http://www.naukri.com/job-listings-x-1')).toBe(false);
    expect(isOnSite('lever', 'https://jobs.lever.co@evil.example/x')).toBe(false);
  });

  it('waits for a page that did not load, and leaves one that went elsewhere', async () => {
    entered = 'not_loaded';
    await runner.wake();
    for (let count = 0; count < 5; count += 1) await runner.loaded(41);
    expect(browser.reload).toHaveBeenCalledTimes(3);
    expect(reports).toEqual([]);
    entered = 'away';
    await runner.loaded(41);
    expect(past()[0]).toMatchObject({ reason: 'other_site' });
  });

  it('listens only to its own tab', async () => {
    await fillIn();
    expect(await runner.hear(99, ready)).toEqual({ do: 'nothing' });
    expect(reports).toEqual([]);
  });
});

describe('never twice', () => {
  it('does not press when "submitting" does not reach Rolish', async () => {
    await fillIn();
    refuse = ({ state }) => (state === 'submitting' ? new PanelApiError('network', 'x') : null);
    expect(await runner.hear(41, ready)).toEqual({ do: 'nothing' });
    expect(states()).toEqual(['stopped']);
    expect(past()[0]).toMatchObject({ state: 'stopped', detail: 'not_told' });
  });

  it('does not press when Rolish says it is no longer ours', async () => {
    await fillIn();
    refuse = () => new PanelApiError('conflict', 'x');
    expect(await runner.hear(41, ready)).toEqual({ do: 'nothing' });
    expect(run()).toBeUndefined();
  });

  it('says "press" once, whatever the page asks after that', async () => {
    await fillIn();
    expect(await runner.hear(41, ready)).toMatchObject({ do: 'press' });
    expect(await runner.hear(41, ready)).toEqual({ do: 'nothing' });
    expect(await runner.hear(41, hello)).toMatchObject({ do: 'watch' });
    runner = wakeUp();
    expect(await runner.hear(41, ready)).toEqual({ do: 'nothing' });
    expect(await runner.hear(41, hello)).toMatchObject({ do: 'watch' });
    expect(states()).toEqual(['submitting']);
  });

  it('gives up before the press when the lease is about to end', async () => {
    await fillIn();
    now = START + 10 * MINUTE - LIMITS.margin + 1;
    expect(await runner.hear(41, ready)).toEqual({ do: 'nothing' });
    expect(states()).toEqual(['needs_you']);
  });

  it('no confirmation is "could not confirm", and is not tried again', async () => {
    await fillIn();
    await runner.hear(41, ready);
    await runner.hear(41, { kind: 'apply:silent' });
    expect(states()).toEqual(['submitting', 'unconfirmed']);
    await runner.go();
    expect(browser.open).toHaveBeenCalledTimes(1);
  });

  it('is not opened again when Rolish hands it out before it heard how it ended', async () => {
    await fillIn();
    await runner.hear(41, ready);
    refuse = () => new PanelApiError('network', 'x');
    await runner.hear(41, { kind: 'apply:confirmed', proof: 'Thank you' });
    expect(run()).toMatchObject({ step: 'telling' });
    now = START + 11 * MINUTE;
    await runner.wake();
    expect(run()).toBeUndefined();
    refuse = null;
    queue = [task(7, { leaseUntil: new Date(now + 10 * MINUTE).toISOString() })];
    await runner.go();
    expect(browser.open).toHaveBeenCalledTimes(1);
    expect(reports.at(-1)).toEqual([7, { state: 'applied', proof: 'Thank you' }]);
  });

  it('a question after the press that Rolish does not take is "could not confirm"', async () => {
    await fillIn();
    await runner.hear(41, ready);
    refuse = ({ state }) => (state === 'needs_you' ? new PanelApiError('conflict', 'x') : null);
    await runner.hear(41, { kind: 'apply:needs', reason: 'question', isUnsent: true });
    expect(states()).toEqual(['submitting', 'unconfirmed']);
  });
});

describe('a worker that was put to sleep', () => {
  it('goes on where it was, before the press', async () => {
    await runner.wake();
    runner = wakeUp();
    await runner.wake();
    expect(browser.open).toHaveBeenCalledTimes(1);
    expect(browser.enter).toHaveBeenCalledWith(41);
    runner = wakeUp();
    expect(await runner.hear(41, hello)).toMatchObject({ do: 'fill' });
    runner = wakeUp();
    expect(await runner.hear(41, ready)).toMatchObject({ do: 'press' });
  });

  it('presses nothing when it was cut off while telling Rolish', async () => {
    await fillIn();
    kept.set(KEYS.run, { ...run(), step: 'asking' });
    runner = wakeUp();
    // The page is the first to notice, and does not know why.
    await runner.hear(41, { kind: 'apply:needs', reason: 'changed_page', isUnsent: true });
    expect(states()).toEqual(['stopped']);
    expect(past()[0]).toMatchObject({ detail: 'cut' });
  });

  it('tells again what Rolish did not hear', async () => {
    await fillIn();
    await runner.hear(41, ready);
    refuse = () => new PanelApiError('network', 'x');
    await runner.hear(41, { kind: 'apply:confirmed', proof: 'Thank you' });
    refuse = null;
    runner = wakeUp();
    await runner.wake();
    expect(reports.at(-1)).toEqual([7, { state: 'applied', proof: 'Thank you' }]);
    expect(run()).toBeUndefined();
  });

  it('ends by itself what takes too long', async () => {
    await fillIn();
    now += LIMITS.filling + 1;
    await runner.wake();
    expect(reports).toEqual([[7, { state: 'needs_you', reason: 'changed_page' }]]);
    queue = [task(8, { leaseUntil: new Date(now + 10 * MINUTE).toISOString() })];
    await runner.go();
    await runner.hear(41, hello);
    await runner.hear(41, ready);
    now += LIMITS.confirming + 1;
    await runner.wake();
    expect(reports.at(-1)).toEqual([8, { state: 'unconfirmed' }]);
  });
});

describe('Stop, and a closed tab', () => {
  it('before the press: nothing is sent, and nothing else starts', async () => {
    queue = [task(7), task(8)];
    await fillIn();
    await runner.stop();
    expect(browser.halt).toHaveBeenCalledWith(41);
    expect(states()).toEqual(['stopped']);
    expect(await runner.hear(41, ready)).toEqual({ do: 'nothing' });
    await runner.wake();
    expect(browser.open).toHaveBeenCalledTimes(1);
    await runner.go();
    expect(browser.open).toHaveBeenCalledTimes(2);
  });

  it('while Rolish is being told: it is not pressed', async () => {
    await fillIn();
    let arrive = () => {};
    rolish.report.mockImplementationOnce(() => new Promise<void>((done) => (arrive = done)));
    const told = runner.hear(41, ready);
    await vi.waitFor(() => expect(run()?.step).toBe('asking'));
    const stopping = runner.stop();
    await vi.waitFor(() => expect(browser.halt).toHaveBeenCalled());
    arrive();
    expect(await told).toEqual({ do: 'nothing' });
    await stopping;
    expect(states()).toEqual(['stopped']);
  });

  it('after the press: this one is seen through, and then it stops', async () => {
    queue = [task(7), task(8)];
    await fillIn();
    await runner.hear(41, ready);
    await runner.stop();
    expect(run()).toMatchObject({ step: 'pressed', isStopping: true });
    await runner.hear(41, { kind: 'apply:confirmed', proof: 'Thank you' });
    expect(states()).toEqual(['submitting', 'applied']);
    expect(browser.open).toHaveBeenCalledTimes(1);
  });

  it('a closed tab: nothing sent before the press, unknown after it', async () => {
    await fillIn();
    await runner.closed(41);
    expect(states()).toEqual(['stopped']);
    queue = [task(8)];
    await runner.go();
    await runner.hear(41, hello);
    await runner.hear(41, ready);
    await runner.closed(41);
    expect(reports.at(-1)).toEqual([8, { state: 'unconfirmed' }]);
  });
});

describe('when the person is needed', () => {
  it('a question goes to Rolish with its options, and the next one starts', async () => {
    queue = [task(7), task(8)];
    await fillIn();
    const questions = [{ question: 'Notice period', options: ['30 days', '60 days'] }];
    await runner.hear(41, { kind: 'apply:needs', reason: 'question', questions, isUnsent: true });
    expect(reports).toEqual([[7, { state: 'needs_you', reason: 'question', questions }]]);
    expect(run()?.task.id).toBe(8);
  });

  it.each(['captcha', 'code', 'sign_in', 'blocked'] as const)(
    '%s: its tab stays in front and nothing opens over it',
    async (reason) => {
      queue = [task(7), task(8)];
      on = ['greenhouse', 'naukri'];
      await fillIn();
      await runner.hear(41, { kind: 'apply:needs', reason, isUnsent: true });
      await runner.wake();
      expect(browser.front).toHaveBeenCalledWith(41);
      expect(browser.open).toHaveBeenCalledTimes(1);
      expect(kept.get(KEYS.pause)).toBe('you');
      // A site that says stop is off here at once, before Rolish says so.
      expect(
        (kept.get(KEYS.on) as SiteRow[]).flatMap(({ site, isOn }) => (isOn ? [site] : [])),
      ).toEqual(reason === 'blocked' ? ['naukri'] : ['greenhouse', 'naukri']);
    },
  );

  it('a check after the press gives them time, inside the lease', async () => {
    await fillIn();
    await runner.hear(41, ready);
    const told = await runner.hear(41, { kind: 'apply:waits', reason: 'captcha' });
    expect(told).toMatchObject({ do: 'watch', until: START + LIMITS.person });
    expect(states()).toEqual(['submitting']);
    now += 5 * MINUTE;
    await runner.wake();
    expect(run()).toMatchObject({ step: 'pressed', waits: 'captcha' });
  });

  it('tells Rolish when they finish it in that tab themselves', async () => {
    await fillIn();
    await runner.hear(41, { kind: 'apply:needs', reason: 'question', isUnsent: true });
    expect(await runner.hear(41, hello)).toEqual({ do: 'theirs', site: 'greenhouse' });
    await runner.hear(41, { kind: 'apply:confirmed', proof: 'Thank you' });
    expect(reports.at(-1)).toEqual([7, { state: 'applied', proof: 'Thank you' }]);
    expect(past()[0]).toMatchObject({ state: 'applied' });
  });
});

it('what they sent by hand is never sent again, also when Rolish hears of it late', async () => {
  await fillIn();
  await runner.hear(41, { kind: 'apply:needs', reason: 'question', isUnsent: true });
  refuse = () => new PanelApiError('conflict', 'x');
  await runner.hear(41, { kind: 'apply:confirmed', proof: 'Thank you' });
  expect(past()[0]).toMatchObject({ state: 'applied' });
  refuse = null;
  queue = [task(7)];
  await runner.go();
  expect(browser.open).toHaveBeenCalledTimes(1);
  expect(reports.at(-1)).toEqual([7, { state: 'applied', proof: 'Thank you' }]);
});

it('another account finds nothing of the one before', async () => {
  await fillIn();
  await runner.forget();
  expect([...kept.keys()]).toEqual([]);
});

describe('one that was pressed in an earlier run', () => {
  beforeEach(() => void (queue = [task(7, { resumed: true })]));

  it('is only watched: no road leads to a press', async () => {
    expect(await fillIn()).toMatchObject({ do: 'watch', isResumed: true });
    expect(await runner.hear(41, ready)).toEqual({ do: 'nothing' });
    runner = wakeUp();
    expect(await runner.hear(41, hello)).toMatchObject({ do: 'watch' });
    await runner.hear(41, { kind: 'apply:silent' });
    expect(reports).toEqual([[7, { state: 'unconfirmed' }]]);
  });

  it('takes the tab where the form still stands', async () => {
    kept.set(KEYS.past, [{ id: 7, tabId: 33, state: 'needs_you', reason: 'question' }]);
    await runner.wake();
    expect(browser.open).not.toHaveBeenCalled();
    expect(browser.again).toHaveBeenCalledWith(33);
    expect(await runner.hear(33, hello)).toMatchObject({ do: 'watch', isResumed: true });
    const questions = [{ question: 'And one more?' }];
    await runner.hear(33, { kind: 'apply:needs', reason: 'question', questions, isUnsent: true });
    expect(reports).toEqual([[7, { state: 'needs_you', reason: 'question', questions }]]);
  });

  it.each([
    ['its page does not open', { url: 'https://job-boards.greenhouse.io/x' }, true],
    ['its address is not on the site', { url: 'https://example.com/x' }, false],
  ])('is "could not confirm" when %s', async (_name, more, isFailing) => {
    queue = [task(7, { resumed: true, ...more })];
    if (isFailing) browser.open.mockRejectedValueOnce(new Error('x'));
    await runner.wake();
    expect(reports).toEqual([[7, { state: 'unconfirmed' }]]);
  });
});

it('a list with a site or a reason this version does not know shows the rest', () => {
  const row = { id: 1, site: 'naukri', title: 'Designer', company: 'Brindlecart' };
  const list = listResponseSchema.parse({
    waiting: [row, { ...row, site: 'later' }],
    needsYou: [{ ...row, reason: 'something new' }],
  });
  expect(list.waiting).toEqual([row]);
  expect(list.needsYou).toEqual([{ ...row, reason: 'changed_page', questions: [] }]);
});

describe('talking to Rolish', () => {
  const ORIGIN = 'https://rolish.example';
  const make = (answer: () => Response) => {
    const fetchFn = vi.fn(async (_url: string, _init: RequestInit) => answer());
    return {
      fetchFn,
      api: new ApplyApi(ORIGIN, async () => 't', fetchFn as unknown as typeof fetch),
    };
  };
  it('a report counts only when Rolish answers it properly', async () => {
    const good = make(() => Response.json({ done: true }));
    await good.api.report(7, { state: 'submitting' });
    expect(good.fetchFn.mock.calls[0]?.[0]).toBe(`${ORIGIN}/api/panel/apply/7/report`);
    expect(good.fetchFn.mock.calls[0]?.[1].body).toBe('{"state":"submitting"}');
    const page = make(() => new Response('<html>Sign in to this network</html>'));
    await expect(page.api.report(7, { state: 'submitting' })).rejects.toThrow();
  });
  it('takes the resume from Rolish alone, and only a PDF', async () => {
    const good = make(() => new Response('%PDF-1.7 x'));
    expect(atob(await good.api.pdf(`${ORIGIN}/api/panel/apply/7/resume`))).toBe('%PDF-1.7 x');
    expect(good.fetchFn.mock.calls[0]?.[1]).toMatchObject({ method: 'GET' });
    await expect(good.api.pdf('https://evil.example/api/panel/apply/7/resume')).rejects.toThrow();
    const page = make(() => new Response('<html>'));
    await expect(page.api.pdf(`${ORIGIN}/api/panel/apply/7/resume`)).rejects.toThrow();
  });
});

describe('a portal they sign in to', () => {
  const naukri = (id = 7, more: Partial<NextTask> = {}) =>
    task(id, { site: 'naukri', url: 'https://www.naukri.com/job-listings-x-1', ...more });
  beforeEach(() => {
    on = ['naukri'];
    queue = [naukri()];
  });

  const send = { state: 'needs_you', reason: 'send' };

  it('gets the first press from the person, and the next one from Rolish', async () => {
    queue = [naukri(7, { mayPress: false }), naukri(8)];
    await fillIn();
    expect(await runner.hear(41, ready)).toEqual({ do: 'yours' });
    expect(reports).toEqual([[7, send]]);
    // The page goes on, and no other form opens over it.
    expect(browser.halt).not.toHaveBeenCalled();
    expect(kept.get(KEYS.pause)).toBe('you');
    await runner.hear(41, { kind: 'apply:confirmed', proof: 'Applied' });
    expect(reports.at(-1)).toEqual([7, { state: 'applied', proof: 'Applied' }]);
    // The next one follows by itself.
    expect(run()?.task.id).toBe(8);
    await runner.loaded(41);
    await runner.hear(41, hello);
    expect(await runner.hear(41, ready)).toMatchObject({ do: 'press' });
  });

  it('gets no press when Rolish says it may not', async () => {
    queue = [naukri(7, { mayPress: false })];
    await fillIn();
    expect(await runner.hear(41, ready)).toEqual({ do: 'yours' });
    expect(reports).toEqual([[7, send]]);
  });

  it('on Indeed every last press is theirs', async () => {
    on = ['indeed'];
    queue = [task(7, { site: 'indeed', url: 'https://in.indeed.com/viewjob?jk=1' })];
    await fillIn();
    expect(await runner.hear(41, ready)).toEqual({ do: 'yours' });
  });

  it('is not pressed after a 409, and the panel says why', async () => {
    refuse = ({ state }) => (state === 'submitting' ? new PanelApiError('conflict', 'x') : null);
    await fillIn();
    expect(await runner.hear(41, ready)).toEqual({ do: 'nothing' });
    expect(reports).toEqual([[7, { state: 'stopped' }]]);
    expect(past()[0]).toMatchObject({ state: 'stopped', detail: 'refused' });
  });

  it('is left to them at the company’s page after a 409 there', async () => {
    on = ['naukri', 'lever'];
    refuse = ({ state }) => (state === 'submitting' ? new PanelApiError('conflict', 'x') : null);
    await fillIn();
    await runner.hear(41, { kind: 'apply:away', href: null });
    landed = 'lever';
    await runner.loaded(41);
    await runner.hear(41, hello);
    expect(await runner.hear(41, ready)).toEqual({ do: 'nothing' });
    const left = { state: 'needs_you', reason: 'other_site', appliedOn: 'lever' };
    expect(reports).toEqual([[7, left]]);
  });

  it('goes on at the company’s page only when that one is switched on', async () => {
    const away = { kind: 'apply:away', href: null } as const;
    on = ['naukri', 'lever'];
    allowed = ['naukri'];
    await fillIn();
    expect(await runner.hear(41, away)).toEqual({ do: 'leave' });
    await runner.opened(52, 41);
    landed = 'lever';
    await runner.loaded(52);
    expect(run()?.step).toBe('leaving');
    allowed = ['naukri', 'lever'];
    await runner.loaded(52);
    expect(run()).toMatchObject({ step: 'opening', site: 'lever', tabId: 52 });
    expect(await runner.hear(52, hello)).toMatchObject({ do: 'fill', site: 'lever' });
    // No account is needed there, so it is not a first one.
    expect(await runner.hear(52, ready)).toMatchObject({ do: 'press' });
  });

  it('counts one that led to a company’s page for that page, never for the portal', async () => {
    on = ['naukri', 'lever'];
    // No first one on Naukri yet. The company's page needs none.
    queue = [naukri(7, { mayPress: false })];
    await fillIn();
    await runner.hear(41, { kind: 'apply:away', href: null });
    landed = 'lever';
    await runner.loaded(41);
    await runner.hear(41, hello);
    expect(await runner.hear(41, ready)).toMatchObject({ do: 'press' });
    expect(reports.at(-1)).toEqual([7, { state: 'submitting', appliedOn: 'lever' }]);
    await runner.hear(41, { kind: 'apply:confirmed', proof: 'Submitted' });
    expect(reports.at(-1)).toEqual([
      7,
      { state: 'applied', proof: 'Submitted', appliedOn: 'lever' },
    ]);
  });

  it('does not go on at a company’s page that has had enough for today', async () => {
    on = ['naukri', 'lever'];
    full = ['lever'];
    await fillIn();
    await runner.hear(41, { kind: 'apply:away', href: null });
    landed = 'lever';
    await runner.loaded(41);
    expect(run()?.step).toBe('leaving');
  });

  it('leaves an unknown company page to them, after a while', async () => {
    await fillIn();
    await runner.hear(41, { kind: 'apply:away', href: 'https://careers.brindlecart.example/1' });
    expect(browser.go).toHaveBeenCalledWith(41, 'https://careers.brindlecart.example/1');
    await runner.loaded(41);
    now += MINUTE;
    await runner.wake();
    expect(reports.at(-1)).toEqual([7, { state: 'needs_you', reason: 'other_site' }]);
  });
});

describe('the switch in Rolish', () => {
  it('is the only one: a site that is not on there is not asked for, whatever Chrome allows', async () => {
    on = ['lever'];
    await runner.wake();
    expect(rolish.next).toHaveBeenCalledWith(['lever']);
    // Rolish hands out one of another site all the same: it is not opened.
    queue = [task(8)];
    await runner.go();
    expect(browser.open).not.toHaveBeenCalled();
  });
  it('is asked each time, and is not enough without Chrome', async () => {
    queue = [];
    await runner.go();
    expect(rolish.next).toHaveBeenCalledTimes(1);
    on = [];
    await runner.go();
    on = ['greenhouse'];
    allowed = ['lever'];
    await runner.go();
    expect(rolish.next).toHaveBeenCalledTimes(1);
  });
});

describe('a site whose form we do not know', () => {
  const foundit = (more: Partial<NextTask> = {}) =>
    task(7, {
      site: 'foundit',
      url: 'https://www.foundit.in/job/product-manager-1234567',
      ...more,
    });
  const left = { state: 'needs_you', reason: 'by_hand' };
  const open = async () => {
    const told = await fillIn();
    expect(await runner.hear(41, ready)).toEqual({ do: 'yours' });
    return told;
  };
  beforeEach(() => {
    on = ['foundit', 'lever'];
    queue = [foundit()];
    landed = 'foundit';
  });

  it('is opened and left to them, also when Rolish says that it may press', async () => {
    expect(await open()).toMatchObject({ do: 'help', isFirst: true, led: null });
    expect(reports).toEqual([[7, left]]);
    expect(browser.halt).not.toHaveBeenCalled();
    expect(kept.get(KEYS.pause)).toBe('you');
  });

  it('is applied to when they say so, as their word, and the next one follows', async () => {
    await open();
    queue = [task(8, { site: 'lever', url: 'https://jobs.lever.co/x/1/apply' })];
    expect(await runner.hear(41, { kind: 'apply:went' })).toEqual({ do: 'kept', isHeard: true });
    expect(reports.at(-1)).toEqual([7, { state: 'sent_by_person' }]);
    expect(past()[0]).toMatchObject({ state: 'applied', isTheirWord: true });
    expect(kept.get(KEYS.help)).toEqual([]);
    expect(run()?.task.id).toBe(8);
  });

  it('is asked again when Rolish did not hear them', async () => {
    await open();
    refuse = () => new Error('offline');
    expect(await runner.hear(41, { kind: 'apply:went' })).toEqual({ do: 'kept', isHeard: false });
    expect(past()[0]).toMatchObject({ state: 'needs_you', detail: 'unheard' });
    refuse = null;
    await runner.sentAsTheySay({ id: 7, site: 'foundit', title: 'x', company: 'y' });
    expect(reports.at(-1)).toEqual([7, { state: 'sent_by_person' }]);
    expect(past()).toHaveLength(1);
  });

  it('can be answered in the panel after Chrome was closed', async () => {
    await runner.sentAsTheySay({ id: 7, site: 'foundit', title: 'x', company: 'y' });
    expect(reports).toEqual([[7, { state: 'sent_by_person' }]]);
  });

  it('helps in a new tab only behind their press', async () => {
    await open();
    await runner.opened(50, 41);
    expect(await runner.hear(50, hello)).toEqual({ do: 'nothing' });
    await runner.hear(41, { kind: 'apply:hand', isSend: true, filled: 0 });
    await runner.opened(51, 41);
    const led = { isSend: true };
    expect(await runner.hear(51, hello)).toMatchObject({ do: 'help', isFirst: false, led });
    now += MINUTE;
    expect(await runner.hear(41, hello)).toMatchObject({ do: 'help', led: null });
  });

  it('counts for the company’s page when their press led there', async () => {
    await open();
    landed = 'lever';
    expect(await runner.hear(41, hello)).toEqual({ do: 'nothing' });
    await runner.hear(41, { kind: 'apply:hand', isSend: true, filled: 0 });
    expect(await runner.hear(41, hello)).toMatchObject({ do: 'help', site: 'lever' });
    await runner.hear(41, { kind: 'apply:went' });
    expect(reports.at(-1)).toEqual([7, { state: 'sent_by_person', appliedOn: 'lever' }]);
  });

  it('forgets what was for the form with the last of its tabs, and helps no more after Stop', async () => {
    await open();
    await runner.stop();
    expect(browser.halt).toHaveBeenCalledWith(41);
    expect(await runner.hear(41, hello)).toEqual({ do: 'nothing' });
    await runner.go();
    expect(browser.again).toHaveBeenCalledWith(41);
    await runner.closed(41);
    expect(kept.get(KEYS.help)).toEqual([]);
  });
});

describe('the resume on their Naukri profile', () => {
  const file = (version: string) => ({
    ...{ name: 'Meera-Sample-Resume.pdf', version: version.repeat(64) },
    url: 'https://rolish.example/api/panel/apply/7/profile-resume',
  });
  const naukri = (id: number, more: Partial<NextTask> = {}) =>
    task(id, {
      ...{ site: 'naukri', url: `https://www.naukri.com/job-listings-x-${id}` },
      ...{ profileResume: file('a'), ...more },
    });
  const usualBack = (): RestoreTask => ({
    ...{ site: 'naukri', purpose: 'usual', resume: file('b') },
    leaseUntil: new Date(now + 10 * MINUTE).toISOString(),
  });
  const before = { fileName: 'Old.pdf', date: 'Sep 14, 2025' };
  const shown = {
    kind: 'apply:shown',
    fileName: 'Meera-Sample-Resume.pdf',
    shownDate: 'Dec 30, 2026',
  } as const;
  /** To their profile, with the file given to the page once. */
  const toProfile = async () => {
    expect(await fillIn()).toMatchObject({ do: 'fill', needsProfile: true });
    await runner.hear(41, { kind: 'apply:profile' });
    expect(browser.go).toHaveBeenLastCalledWith(41, PROFILE_URL);
    expect(await runner.hear(41, hello)).toMatchObject({ do: 'profile', step: 'put' });
    expect(await runner.hear(41, { kind: 'apply:put', before })).toMatchObject({ do: 'file' });
  };
  beforeEach(() => {
    on = ['naukri'];
    queue = [naukri(7)];
  });

  it('goes first: said, put there once, seen, said, and only then the application', async () => {
    await toProfile();
    await runner.hear(41, { kind: 'apply:given', isTaken: true });
    expect(await runner.hear(41, hello)).toMatchObject({ step: 'check', isTaken: true, before });
    await runner.hear(41, shown);
    expect(reports.map(([, report]) => report)).toEqual([
      { state: 'updating_resume' },
      {
        ...{ state: 'resume_ready', fileName: shown.fileName, shownDate: shown.shownDate },
        version: 'a'.repeat(64),
      },
    ]);
    expect(browser.go).toHaveBeenLastCalledWith(41, naukri(7).url);
    expect(await runner.hear(41, hello)).toMatchObject({
      ...{ do: 'fill', needsProfile: false, profileName: 'Meera-Sample-Resume.pdf' },
    });
    expect(await runner.hear(41, ready)).toMatchObject({ do: 'press' });
  });

  it('gives the page the file once, also after the worker was put to sleep', async () => {
    await toProfile();
    runner = wakeUp();
    expect(await runner.hear(41, { kind: 'apply:put', before })).toEqual({ do: 'nothing' });
    // The page loaded again by itself: it is looked at, and gets nothing.
    expect(await runner.hear(41, hello)).toMatchObject({ step: 'check', isTaken: false });
  });

  it('is never followed by a press when nobody saw it', async () => {
    await toProfile();
    await runner.hear(41, { kind: 'apply:needs', reason: 'resume_not_updated', isUnsent: true });
    expect(states()).toEqual(['updating_resume', 'needs_you']);
    expect(past()[0]).toMatchObject({ reason: 'resume_not_updated' });
    // A page that skips all of it gets no press either.
    reports = [];
    queue = [naukri(8)];
    await runner.go();
    await runner.hear(41, hello);
    expect(await runner.hear(41, ready)).toEqual({ do: 'nothing' });
    expect(reports).toEqual([[8, { state: 'needs_you', reason: 'resume_not_updated' }]]);
  });

  it('leaves the profile alone when Rolish says no, and does not press when it says no later', async () => {
    refuse = ({ state }) =>
      state === 'updating_resume' ? new PanelApiError('conflict', 'No.') : null;
    await fillIn();
    await runner.hear(41, { kind: 'apply:profile' });
    expect(browser.go).not.toHaveBeenCalled();
    expect(past()[0]).toMatchObject({ reason: 'resume_not_updated', detail: 'refused' });
    refuse = ({ state }) =>
      state === 'resume_ready' ? new PanelApiError('conflict', 'No.') : null;
    queue = [naukri(8)];
    await runner.go();
    await runner.hear(41, hello);
    await runner.hear(41, { kind: 'apply:profile' });
    await runner.hear(41, hello);
    await runner.hear(41, { kind: 'apply:put', before });
    await runner.hear(41, { kind: 'apply:given', isTaken: true });
    await runner.hear(41, shown);
    expect(browser.go).not.toHaveBeenCalledWith(41, naukri(8).url);
    expect(states()).not.toContain('submitting');
  });

  it('ends when the profile takes too long, asks for a sign-in, or they stop', async () => {
    await toProfile();
    now += LIMITS.updating + 1;
    await runner.wake();
    expect(past()[0]).toMatchObject({ reason: 'resume_not_updated' });
    queue = [naukri(8)];
    await runner.go();
    await runner.hear(41, hello);
    await runner.hear(41, { kind: 'apply:profile' });
    await runner.hear(41, { kind: 'apply:needs', reason: 'sign_in', isUnsent: true });
    expect(past()[0]).toMatchObject({ id: 8, reason: 'sign_in' });
    queue = [naukri(9)];
    await runner.go();
    await runner.hear(41, hello);
    await runner.hear(41, { kind: 'apply:profile' });
    await runner.stop();
    expect(reports.at(-1)).toEqual([9, { state: 'stopped' }]);
  });

  it('one that was pressed before goes on without touching the profile', async () => {
    queue = [naukri(7, { resumed: true, profileResume: null })];
    await runner.wake();
    await runner.loaded(41);
    expect(await runner.hear(41, hello)).toMatchObject({ do: 'watch', isResumed: true });
    expect(await runner.hear(41, { kind: 'apply:profile' })).toEqual({ do: 'nothing' });
    expect(browser.go).not.toHaveBeenCalled();
  });

  const putBack = async () => {
    expect(await runner.hear(41, hello)).toMatchObject({ do: 'profile', why: 'usual' });
    await runner.hear(41, { kind: 'apply:put', before });
    await runner.hear(41, { kind: 'apply:given', isTaken: true });
    await runner.hear(41, hello);
    await runner.hear(41, shown);
  };
  it('puts their usual one back, also when Naukri is switched off', async () => {
    on = [];
    queue = [];
    usual = usualBack();
    await runner.wake();
    expect(rolish.next).toHaveBeenCalledWith(['naukri']);
    expect(browser.open).toHaveBeenCalledWith(PROFILE_URL);
    await putBack();
    expect(restored).toEqual([
      {
        ...{ state: 'restored', fileName: shown.fileName, shownDate: shown.shownDate },
        version: 'b'.repeat(64),
      },
    ]);
    expect(kept.get(KEYS.restore)).toBeUndefined();
    expect(kept.get(KEYS.restored)).toMatchObject({ purpose: 'usual', reason: null });
    expect(reports).toEqual([]);
  });

  it('loads the profile again when it did not come, and says so when it never does', async () => {
    usual = usualBack();
    queue = [];
    entered = 'not_loaded';
    await runner.wake();
    await runner.loaded(41);
    await runner.wake();
    expect(browser.reload).toHaveBeenCalledTimes(2);
    expect(browser.open).toHaveBeenCalledTimes(1);
    expect(restored).toEqual([]);
    now += LIMITS.updating + 1;
    await runner.wake();
    expect(restored).toEqual([{ state: 'not_restored', reason: 'changed_page' }]);
  });

  it('never loads a page again after the press', async () => {
    queue = [naukri(7, { profileResume: null })];
    await fillIn();
    expect(await runner.hear(41, ready)).toMatchObject({ do: 'press' });
    entered = 'not_loaded';
    await runner.loaded(41);
    await runner.wake();
    expect(browser.reload).not.toHaveBeenCalled();
  });

  it('puts it back once they stopped the one that waited for their press', async () => {
    queue = [naukri(7, { mayPress: false, profileResume: null })];
    await fillIn();
    expect(await runner.hear(41, ready)).toEqual({ do: 'yours' });
    usual = usualBack();
    backState = 'held';
    await runner.check();
    expect(browser.open).toHaveBeenCalledTimes(1);
    expect(kept.get(KEYS.pause)).toBe('you');
    // Stopped in Rolish.
    settled = [7];
    backState = 'due';
    await runner.check();
    expect(browser.open).toHaveBeenLastCalledWith(PROFILE_URL);
    expect(kept.get(KEYS.pause)).toBeUndefined();
  });

  it('says why it could not, starts nothing over it, and never after Stop', async () => {
    usual = usualBack();
    queue = [];
    await runner.wake();
    await runner.check();
    expect(browser.open).toHaveBeenCalledTimes(1);
    await runner.hear(41, { kind: 'apply:needs', reason: 'resume_not_updated', isUnsent: true });
    expect(restored).toEqual([{ state: 'not_restored', reason: 'changed_page' }]);
    usual = usualBack();
    await runner.go();
    expect(browser.open).toHaveBeenCalledTimes(2);
    await runner.stop();
    expect(kept.get(KEYS.restore)).toBeUndefined();
    expect(restored).toHaveLength(1);
    await runner.check();
    expect(browser.open).toHaveBeenCalledTimes(2);
  });
});
