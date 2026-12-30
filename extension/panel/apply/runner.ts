import { PanelApiError } from '../api';
import { reportSchema, type NextTask, type Report, type RunnerSite } from './contract';
import type { FormFile, FromPage, Told } from './messages';
import { APPLY_SITES, isOnSite, placeOf } from './sites';
import {
  holds,
  KEYS,
  LIMITS,
  overdue,
  pastOf,
  type Gone,
  type Outcome,
  type Past,
  type Pause,
  type Run,
  type SiteChoices,
} from './state';

export interface Rolish {
  next(sites: RunnerSite[]): Promise<NextTask | null>;
  report(id: number, report: Report): Promise<void>;
  pdf(address: string): Promise<string>;
}
export type Entered = 'in' | 'away' | 'not_loaded';
/** The few things the runner does with Chrome. */
export interface Browser {
  /** Open in front, where the person sees it. */
  open(url: string): Promise<number>;
  front(tabId: number): Promise<void>;
  /**
   * Put our script in the page. `away`: it is not on a site that was allowed. `not_loaded`: it is,
   * and the page did not come, so Chrome tries again by itself.
   */
  enter(tabId: number): Promise<Entered>;
  halt(tabId: number): Promise<void>;
  /** A page that was left to the person is to ask again. False: nobody of ours is in it. */
  again(tabId: number): Promise<boolean>;
  isOpen(tabId: number): Promise<boolean>;
}
export interface Store {
  get<T>(key: string): Promise<T | null>;
  set(key: string, value: unknown): Promise<void>;
}

/**
 * One application at a time, from "what is next" to what Rolish is told. It holds nothing in
 * memory that matters: every call reads where things stand and writes it before acting on it.
 */
export class Runner {
  private line: Promise<unknown> = Promise.resolve();

  constructor(
    private readonly rolish: Rolish,
    private readonly browser: Browser,
    private readonly store: Store,
    /** Switched on by the person, and allowed in Chrome. */
    private readonly sites: () => Promise<RunnerSite[]>,
    private readonly now: () => number = Date.now,
  ) {}

  /** One thing after the other, however many events arrive at once. */
  private inLine<T>(work: () => Promise<T>): Promise<T> {
    const next = this.line.then(work, work);
    this.line = next.catch(() => undefined);
    return next;
  }
  private run = () => this.store.get<Run>(KEYS.run);
  private async keep(run: Run | null): Promise<void> {
    await this.store.set(KEYS.run, run);
  }
  private move(run: Run, change: Partial<Run>): Run {
    return { ...run, ...change, ...(change.step ? { at: this.now() } : {}) };
  }

  // --- what wakes it --------------------------------------------------------------------

  /** Look where things stand: on an alarm, when Chrome starts, and with every sign of life. */
  wake = (): Promise<void> => this.inLine(() => this.look(false));
  /** Rolish has one in line, as the panel just read. After Stop still nothing starts. */
  check = (): Promise<void> => this.inLine(() => this.look(true));
  /** They pressed for it. */
  go = (): Promise<void> =>
    this.inLine(async () => {
      await this.store.set(KEYS.pause, null);
      await this.look(true);
    });

  private async look(isAsked: boolean): Promise<void> {
    const run = await this.run();
    if (!run) return this.start(isAsked);
    if (run.step === 'telling') return this.tell(run);
    // This worker is not the one that was asking, or it would hold the line: that one was put to
    // sleep on the way. Nothing was pressed, and now nothing will be.
    if (run.step === 'asking') {
      return this.end(run, { report: { state: 'stopped' }, detail: 'cut' });
    }
    if (run.tabId !== null && !(await this.browser.isOpen(run.tabId))) return this.gone(run);
    const late = overdue(run, this.now());
    if (late) return this.end(run, late);
    if (run.tabId === null) return this.open(run);
    // The page may have loaded while nobody listened. Entering twice does nothing.
    if (run.step === 'opening' || (run.task.resumed && run.fills === 0)) {
      await this.browser.enter(run.tabId);
    }
  }

  private async start(isAsked: boolean): Promise<void> {
    if (await this.store.get<Pause>(KEYS.pause)) return;
    const sites = await this.sites();
    if (sites.length === 0) return;
    const last = (await this.store.get<number>(KEYS.asked)) ?? 0;
    if (!isAsked && this.now() - last < LIMITS.idle) return;
    await this.store.set(KEYS.asked, this.now());
    let task: NextTask | null;
    try {
      task = await this.rolish.next(sites);
    } catch {
      // Not reached, or not connected. It is asked again later.
      return;
    }
    if (!task) return;
    const run: Run = {
      ...{ task, tabId: null, step: 'opening', at: this.now(), fills: 0, until: 0 },
      ...{ waits: null, isStopping: false, outcome: null },
      // It starts behind the press, and from there no road leads back to one.
      ...(task.resumed ? { step: 'pressed', until: this.now() + LIMITS.resuming } : {}),
    } as Run;
    const before = (await this.unheard())[task.id];
    // One that is resumed was pressed, and Rolish knows it.
    if (before && (before.proof || !task.resumed)) {
      // It was pressed here and Rolish did not hear how it ended. Never a second time.
      return this.end(run, {
        report: before.proof ? { state: 'applied', proof: before.proof } : { state: 'unconfirmed' },
      });
    }
    if (!sites.includes(task.site) || !isOnSite(task.site, task.url)) {
      return this.end(run, {
        report: task.resumed
          ? { state: 'unconfirmed' }
          : { state: 'needs_you', reason: 'other_site' },
      });
    }
    await this.keep(run);
    await this.open(run);
  }

  private async open(run: Run): Promise<void> {
    try {
      if (run.task.resumed && (await this.takeUp(run))) return;
      const tabId = await this.browser.open(run.task.url);
      await this.keep({ ...run, tabId });
    } catch {
      await this.end(
        run,
        run.task.resumed
          ? { report: { state: 'unconfirmed' } }
          : { report: { state: 'stopped' }, detail: 'cut' },
      );
    }
  }

  /** The tab where the form still waits with its question, if they left it open. */
  private async takeUp(run: Run): Promise<boolean> {
    const past = (await this.store.get<Past[]>(KEYS.past)) ?? [];
    const tabId = past.find(({ id }) => id === run.task.id)?.tabId ?? null;
    if (tabId === null || !(await this.browser.isOpen(tabId))) return false;
    await this.keep({ ...run, tabId });
    await this.browser.front(tabId).catch(() => undefined);
    if (!(await this.browser.again(tabId))) await this.browser.enter(tabId);
    return true;
  }

  // --- what happens in the tab ------------------------------------------------------------

  /** A page finished loading in some tab. */
  loaded = (tabId: number): Promise<void> =>
    this.inLine(async () => {
      const run = await this.run();
      if (run?.tabId === tabId && run.step !== 'telling') {
        const entered = await this.browser.enter(tabId);
        // After the press we wait: the confirmation may still come back to this site.
        if (entered === 'away' && (run.step === 'opening' || run.step === 'filling')) {
          await this.end(run, {
            report: { state: 'needs_you', reason: 'other_site' },
          });
        }
      } else if (await this.theirs(tabId)) await this.browser.enter(tabId);
    });

  closed = (tabId: number): Promise<void> =>
    this.inLine(async () => {
      const run = await this.run();
      if (run?.tabId === tabId && run.step !== 'telling') await this.gone(run);
    });
  /** Their tab is closed. Before the press nothing was sent. After it, nobody knows. */
  private gone(run: Run): Promise<void> {
    return this.end(
      run,
      run.step === 'pressed'
        ? { report: { state: 'unconfirmed' }, detail: 'closed' }
        : { report: { state: 'stopped' }, detail: 'closed' },
    );
  }

  /** At once, and not in line: the line may be waiting for Rolish. */
  stop = async (): Promise<void> => {
    await this.store.set(KEYS.pause, 'stop');
    this.isStopped = true;
    const run = await this.run();
    // After the press the page only stops answering, and still looks for the confirmation.
    if (run?.tabId != null) {
      await this.browser.halt(run.tabId).catch(() => undefined);
    }
    await this.inLine(async () => {
      this.isStopped = false;
      const now = await this.run();
      if (!now || now.step === 'telling') return;
      if (now.step === 'pressed') return this.keep({ ...now, isStopping: true });
      return this.end(now, { report: { state: 'stopped' } });
    });
  };
  private isStopped = false;

  /** Another account, or none. Nothing of the one before runs on, shows, or stays switched on. */
  forget = (): Promise<void> =>
    this.inLine(async () => {
      const run = await this.run();
      if (run?.tabId != null) await this.browser.halt(run.tabId).catch(() => undefined);
      for (const key of [KEYS.run, KEYS.past, KEYS.asked, KEYS.pause, KEYS.sites]) {
        await this.store.set(key, null);
      }
    });

  /** What the page of this tab is to do. Anything unexpected is answered with nothing. */
  hear(tabId: number, message: FromPage): Promise<Told> {
    if (message.kind === 'apply:stop') return this.stop().then(() => ({ do: 'nothing' }));
    return this.inLine(async (): Promise<Told> => {
      const run = await this.run();
      if (!run || run.tabId !== tabId || run.step === 'telling') {
        const past = await this.theirs(tabId);
        if (past && message.kind === 'apply:hello') return { do: 'theirs', site: past.site };
        if (past && message.kind === 'apply:confirmed') await this.sentByHand(past, message.proof);
        return { do: 'nothing' };
      }
      // Nobody holds the line, so the worker that was telling Rolish is gone. See `look`.
      if (run.step === 'asking') {
        await this.look(false);
        return { do: 'nothing' };
      }
      switch (message.kind) {
        case 'apply:hello':
          return this.hello(run);
        case 'apply:beat':
          await this.look(false);
          return { do: 'nothing' };
        case 'apply:ready':
          return run.step === 'filling' ? this.ask(run) : { do: 'nothing' };
        case 'apply:needs': {
          if (run.step === 'pressed' && !message.isUnsent) return { do: 'nothing' };
          const { reason, questions, detail } = message;
          await this.end(run, {
            report: {
              state: 'needs_you',
              reason,
              ...(questions?.length ? { questions } : {}),
            },
            ...(detail ? { detail } : {}),
          });
          return { do: 'nothing' };
        }
        case 'apply:waits':
          if (run.step === 'pressed' && !run.waits) {
            const until = Math.min(
              this.now() + LIMITS.person,
              Date.parse(run.task.leaseUntil) - LIMITS.margin,
            );
            const next = { ...run, waits: message.reason, until: Math.max(run.until, until) };
            await this.keep(next);
            await this.browser.front(tabId).catch(() => undefined);
            return this.watch(next);
          }
          return { do: 'nothing' };
        case 'apply:confirmed':
          // Before the press only a page that says "you have applied to this already".
          await this.end(run, { report: { state: 'applied', proof: message.proof } });
          return { do: 'nothing' };
        case 'apply:held':
          if (run.step === 'pressed') await this.end(run, { report: { state: 'stopped' } });
          return { do: 'nothing' };
        case 'apply:silent':
          if (run.step === 'pressed') await this.end(run, { report: { state: 'unconfirmed' } });
          return { do: 'nothing' };
      }
    });
  }

  private watch = ({ task, until }: Run): Told => ({
    do: 'watch',
    site: task.site,
    until,
    fields: task.fields,
    answers: task.answers,
    isResumed: task.resumed ?? false,
  });

  private async hello(run: Run): Promise<Told> {
    if (run.step === 'pressed') {
      if (!run.task.resumed || run.fills > 0) return this.watch(run);
      const sure = Date.parse(run.task.leaseUntil) - LIMITS.margin;
      const until = Math.min(this.now() + LIMITS.confirming, sure);
      const next = { ...run, fills: 1, until };
      await this.keep(next);
      return this.watch(next);
    }
    const { task } = run;
    if (run.fills >= LIMITS.fills) {
      await this.end(run, { report: { state: 'needs_you', reason: 'changed_page' } });
      return { do: 'nothing' };
    }
    let resume: FormFile | null = null;
    try {
      if (APPLY_SITES[task.site].takesFile) {
        resume = { name: task.resume.name, data: await this.rolish.pdf(task.resume.url) };
      }
    } catch {
      await this.end(run, { report: { state: 'stopped' }, detail: 'no_resume' });
      return { do: 'nothing' };
    }
    await this.keep(this.move(run, { step: 'filling', fills: run.fills + 1 }));
    return {
      do: 'fill',
      site: task.site,
      company: task.company,
      fields: task.fields,
      answers: task.answers,
      resume,
    };
  }

  /**
   * The one road to a press. Rolish must have "submitting", and we must have written `pressed`,
   * before the page hears that it may. Whatever fails on the way, nothing is pressed.
   */
  private async ask(run: Run): Promise<Told> {
    const { task } = run;
    const sure = Date.parse(task.leaseUntil) - LIMITS.margin;
    if (this.now() > sure) {
      const late = { report: { state: 'needs_you', reason: 'changed_page' } } as const;
      await this.end(run, { ...late, detail: 'slow' });
      return { do: 'nothing' };
    }
    const asking = this.move(run, { step: 'asking' });
    await this.keep(asking);
    try {
      await this.rolish.report(task.id, { state: 'submitting' });
    } catch {
      await this.end(asking, { report: { state: 'stopped' }, detail: 'not_told' });
      return { do: 'nothing' };
    }
    if (this.isStopped || this.now() > sure) {
      await this.end(asking, { report: { state: 'stopped' } });
      return { do: 'nothing' };
    }
    const until = Math.min(this.now() + LIMITS.confirming, sure);
    await this.remember(task.id, null);
    await this.keep(this.move(asking, { step: 'pressed', until }));
    return { do: 'press', until };
  }

  // --- how it ends ------------------------------------------------------------------------

  private async end(run: Run, outcome: Outcome): Promise<void> {
    const report = reportSchema.safeParse(outcome.report);
    const safe: Outcome = report.success
      ? { ...outcome, report: report.data }
      : { report: { state: 'unconfirmed' } };
    if (run.tabId !== null && run.step !== 'pressed') {
      await this.browser.halt(run.tabId).catch(() => undefined);
    }
    if (safe.report.state === 'needs_you' && safe.report.reason === 'blocked') {
      // The site said stop. It stays off until the person switches it on again.
      const { [placeOf(run.task.site).key]: _off, ...others } =
        (await this.store.get<SiteChoices>(KEYS.sites)) ?? {};
      await this.store.set(KEYS.sites, others);
    }
    if (safe.report.state === 'applied') await this.remember(run.task.id, safe.report.proof);
    if (holds(safe)) {
      if (!(await this.store.get<Pause>(KEYS.pause))) await this.store.set(KEYS.pause, 'you');
      if (run.tabId !== null) await this.browser.front(run.tabId).catch(() => undefined);
    }
    const telling = this.move(run, { step: 'telling', outcome: safe });
    await this.keep(telling);
    await this.tell(telling);
  }

  /** Tell Rolish how it ended, as often as it takes while the lease lasts. */
  private async tell(run: Run): Promise<void> {
    const outcome = run.outcome ?? { report: { state: 'unconfirmed' } as const };
    let isHeard = true;
    try {
      await this.rolish.report(run.task.id, outcome.report);
    } catch (error) {
      const isPassing =
        !(error instanceof PanelApiError) ||
        ['network', 'bad_response', 'server_error', 'too_many'].includes(error.code);
      // Rolish ends the lease itself: pressed becomes "could not confirm", never a second try.
      if (isPassing && this.now() < Date.parse(run.task.leaseUntil)) return;
      isHeard = false;
      if (run.until > 0 && outcome.report.state === 'needs_you') {
        // Pressed, and Rolish takes no question after that: then it is "could not confirm".
        return this.tell({ ...run, outcome: { report: { state: 'unconfirmed' } } });
      }
    }
    if (isHeard) await this.remember(run.task.id);
    const past = (await this.store.get<Past[]>(KEYS.past)) ?? [];
    await this.store.set(
      KEYS.past,
      [pastOf(run, outcome, this.now()), ...past.filter(({ id }) => id !== run.task.id)].slice(
        0,
        LIMITS.past,
      ),
    );
    await this.keep(null);
    if (isHeard) await this.start(true);
  }

  private async unheard(): Promise<Gone> {
    const gone = (await this.store.get<Gone>(KEYS.gone)) ?? {};
    const day = 24 * 60 * 60 * 1000;
    return Object.fromEntries(Object.entries(gone).filter(([, { at }]) => this.now() - at < day));
  }
  /** Pressed, with the site's words if there are any. Without the second value: Rolish knows. */
  private async remember(id: number, proof?: string | null): Promise<void> {
    const gone = await this.unheard();
    if (proof === undefined) delete gone[id];
    else gone[id] = { at: this.now(), proof };
    await this.store.set(KEYS.gone, gone);
  }

  /** A tab that was left to the person, who may finish it there themselves. */
  private async theirs(tabId: number): Promise<Past | null> {
    const past = (await this.store.get<Past[]>(KEYS.past)) ?? [];
    return (
      past.find((it) => it.tabId === tabId && it.state !== 'applied' && it.state !== 'stopped') ??
      null
    );
  }
  private async sentByHand(sent: Past, proof: string): Promise<void> {
    // Written down first. Rolish may not take it now, and may hand this one out again later:
    // then it is told, and the form is not opened a second time.
    await this.remember(sent.id, proof);
    try {
      await this.rolish.report(sent.id, { state: 'applied', proof });
      await this.remember(sent.id);
    } catch {
      // Kept for the next time.
    }
    const past = (await this.store.get<Past[]>(KEYS.past)) ?? [];
    await this.store.set(
      KEYS.past,
      past.map((it): Past => (it.id === sent.id ? { ...it, state: 'applied' } : it)),
    );
  }
}
