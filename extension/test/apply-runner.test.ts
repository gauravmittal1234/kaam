import { beforeEach, describe, expect, it, vi } from 'vitest';
import { PanelApiError } from '../panel/api';
import { ApplyApi, listResponseSchema } from '../panel/apply/api';
import type { NextTask, Report, RunnerSite } from '../panel/apply/contract';
import { Runner, type Entered } from '../panel/apply/runner';
import { isOnSite } from '../panel/apply/sites';
import { dayOf, KEYS, LIMITS, type Past, type Run } from '../panel/apply/state';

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
  ...more,
});

let now = START;
let kept: Map<string, unknown>;
let queue: NextTask[];
let reports: [number, Report][];
let refuse: ((report: Report) => Error | null) | null;
let isTabOpen: boolean;
let entered: Entered;
let on: RunnerSite[];
let landed: RunnerSite | null;
let runner: Runner;
const browser = {
  open: vi.fn(async (_url: string) => 41),
  front: vi.fn(async () => undefined),
  enter: vi.fn(async () => entered),
  halt: vi.fn(async () => undefined),
  again: vi.fn(async () => true),
  go: vi.fn(async (_tabId: number, _url: string) => undefined),
  siteAt: vi.fn(async () => landed),
  isOpen: async () => isTabOpen,
};
const rolish = {
  next: vi.fn(async () => queue.shift() ?? null),
  report: vi.fn(async (id: number, report: Report) => {
    const error = refuse?.(report);
    if (error) throw error;
    reports.push([id, report]);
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
    async () => on,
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
  landed = null;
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
    await runner.loaded(41);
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
      kept.set(KEYS.sites, { company: 'x', naukri: 'y' });
      await fillIn();
      await runner.hear(41, { kind: 'apply:needs', reason, isUnsent: true });
      await runner.wake();
      expect(browser.front).toHaveBeenCalledWith(41);
      expect(browser.open).toHaveBeenCalledTimes(1);
      expect(kept.get(KEYS.pause)).toBe('you');
      // A site that says stop is switched off here too.
      expect(Object.keys(kept.get(KEYS.sites) as object)).toEqual(
        reason === 'blocked' ? ['naukri'] : ['company', 'naukri'],
      );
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
  kept.set(KEYS.sites, { company: 'x' });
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
    queue.push(naukri(8));
    await fillIn();
    expect(await runner.hear(41, ready)).toEqual({ do: 'yours' });
    expect(reports).toEqual([[7, send]]);
    // The page goes on, and no other form opens over it.
    expect(browser.halt).not.toHaveBeenCalled();
    expect(kept.get(KEYS.pause)).toBe('you');
    await runner.hear(41, { kind: 'apply:confirmed', proof: 'Applied' });
    expect(reports.at(-1)).toEqual([7, { state: 'applied', proof: 'Applied' }]);
    expect(kept.get(KEYS.proven)).toEqual({ naukri: now });
    // The next one follows by itself.
    expect(run()?.task.id).toBe(8);
    await runner.loaded(41);
    await runner.hear(41, hello);
    expect(await runner.hear(41, ready)).toMatchObject({ do: 'press' });
  });

  it('gets no press when Rolish says it may not, whatever this browser remembers', async () => {
    kept.set(KEYS.proven, { naukri: 1 });
    queue = [naukri(7, { mayPress: false })];
    await fillIn();
    expect(await runner.hear(41, ready)).toEqual({ do: 'yours' });
    expect(reports).toEqual([[7, send]]);
  });

  it('is not proven by a page that says "applied before"', async () => {
    await fillIn();
    await runner.hear(41, { kind: 'apply:confirmed', proof: 'Applied before' });
    expect(kept.get(KEYS.proven)).toBeUndefined();
  });

  it('on Indeed every last press is theirs', async () => {
    on = ['indeed'];
    kept.set(KEYS.proven, { indeed: 1 });
    queue = [task(7, { site: 'indeed', url: 'https://in.indeed.com/viewjob?jk=1' })];
    await fillIn();
    expect(await runner.hear(41, ready)).toEqual({ do: 'yours' });
  });

  it('is not asked for after its number for the day, until the next day in India', async () => {
    kept.set(KEYS.sent, { naukri: { day: dayOf(now), count: 24 } });
    kept.set(KEYS.proven, { naukri: 1 });
    await fillIn();
    await runner.hear(41, ready);
    await runner.hear(41, { kind: 'apply:confirmed', proof: 'Applied' });
    rolish.next.mockClear();
    await runner.go();
    expect(rolish.next).not.toHaveBeenCalled();
    now += 24 * 60 * MINUTE;
    await runner.go();
    expect(rolish.next).toHaveBeenCalledWith(['naukri']);
  });

  it('goes on at the company’s page only when that one is switched on', async () => {
    const away = { kind: 'apply:away', href: null } as const;
    await fillIn();
    expect(await runner.hear(41, away)).toEqual({ do: 'leave' });
    await runner.opened(52, 41);
    landed = 'lever';
    await runner.loaded(52);
    expect(run()?.step).toBe('leaving');
    on = ['naukri', 'lever'];
    await runner.loaded(52);
    expect(run()).toMatchObject({ step: 'opening', site: 'lever', tabId: 52 });
    expect(await runner.hear(52, hello)).toMatchObject({ do: 'fill', site: 'lever' });
    // No account is needed there, so it is not a first one.
    expect(await runner.hear(52, ready)).toMatchObject({ do: 'press' });
  });

  it('leaves the last press to them there too, while Rolish says that it may not', async () => {
    on = ['naukri', 'lever'];
    queue = [naukri(7, { mayPress: false })];
    await fillIn();
    await runner.hear(41, { kind: 'apply:away', href: null });
    landed = 'lever';
    await runner.loaded(41);
    await runner.hear(41, hello);
    expect(await runner.hear(41, ready)).toEqual({ do: 'yours' });
    expect(reports).toEqual([[7, send]]);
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
