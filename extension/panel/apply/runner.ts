import { PanelApiError } from '../api';
import type { SiteRow } from './api';
import { reportSchema, type NextTask, type Report, type RunnerSite } from './contract';
import type { FormFile, FromPage, Told } from './messages';
import { APPLY_SITES, isOnSite, placeOf } from './sites';
import {
  elsewhere,
  holds,
  KEYS,
  LIMITS,
  overdue,
  pastOf,
  type Gone,
  type Help,
  type Outcome,
  type Past,
  type Pause,
  type Run,
} from './state';

export interface Rolish {
  /** How each site stands there. */
  sites(): Promise<SiteRow[]>;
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
  /** Go to an address the page gave, in the same tab. */
  go(tabId: number, url: string): Promise<void>;
  /** The site in the tab, if it is one that was allowed. */
  siteAt(tabId: number): Promise<RunnerSite | null>;
  /** A page that was left to the person is to ask again. False: nobody of ours is in it. */
  again(tabId: number): Promise<boolean>;
  isOpen(tabId: number): Promise<boolean>;
}
export interface Store {
  get<T>(key: string): Promise<T | null>;
  set(key: string, value: unknown): Promise<void>;
}

const MOST_KEPT = 4 * 1024 * 1024;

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
    /** Those that Chrome lets us open. */
    private readonly allowed: () => Promise<RunnerSite[]>,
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

  /** How the sites stand in Rolish, as it said before this application began. */
  private rows = async () => (await this.store.get<SiteRow[]>(KEYS.on)) ?? [];
  /** Where it may work: on in Rolish, and allowed in Chrome. Whose turn it is Rolish says. */
  sites = async (): Promise<RunnerSite[]> => {
    const on = (await this.rows()).filter(({ isOn }) => isOn);
    if (on.length === 0) return [];
    return (await this.allowed()).filter((site) => on.some((row) => row.site === site));
  };

  // --- what wakes it --------------------------------------------------------------------

  /** Look where things stand: on an alarm, when Chrome starts, and with every sign of life. */
  wake = (): Promise<void> => this.inLine(() => this.look(false));
  /** Rolish has one in line, as the panel just read. After Stop still nothing starts. */
  check = (): Promise<void> => this.inLine(() => this.look(true));
  /** They pressed for it. */
  go = (): Promise<void> =>
    this.inLine(async () => {
      await this.store.set(KEYS.pause, null);
      // The pages where they were being helped are helped again.
      for (const { tabs } of await this.helps()) {
        for (const tabId of tabs) await this.browser.again(tabId);
      }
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
    if ((await this.allowed()).length === 0) return;
    const last = (await this.store.get<number>(KEYS.asked)) ?? 0;
    if (!isAsked && this.now() - last < LIMITS.idle) return;
    await this.store.set(KEYS.asked, this.now());
    let sites: RunnerSite[];
    let task: NextTask | null;
    try {
      // Asked each time: a site can be switched off in Rolish on another device.
      await this.store.set(KEYS.on, await this.rolish.sites());
      sites = await this.sites();
      if (sites.length === 0) return;
      task = await this.rolish.next(sites);
    } catch {
      // Not reached, or not connected. It is asked again later.
      return;
    }
    if (!task) return;
    const run: Run = {
      ...{ task, tabId: null, step: 'opening', at: this.now(), fills: 0, until: 0 },
      ...{ waits: null, isStopping: false, outcome: null, site: task.site, fromTab: null },
      ...{ isAttached: false, isWaiting: false },
      // It starts behind the press, and from there no road leads back to one.
      ...(task.resumed ? { step: 'pressed', until: this.now() + LIMITS.resuming } : {}),
    } as Run;
    const before = (await this.unheard())[task.id];
    // One that is resumed was pressed, and Rolish knows it.
    if (before && (before.proof || !task.resumed)) {
      // It was pressed here and Rolish did not hear how it ended. Never a second time.
      return this.end(run, {
        report: before.proof
          ? {
              ...{ state: 'applied', proof: before.proof },
              ...(before.appliedOn ? { appliedOn: before.appliedOn } : {}),
            }
          : { state: 'unconfirmed' },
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
    const before = past.find(({ id }) => id === run.task.id);
    const tabId = before?.tabId ?? null;
    if (!before || tabId === null || !(await this.browser.isOpen(tabId))) return false;
    await this.keep({ ...run, tabId, site: before.site });
    await this.browser.front(tabId).catch(() => undefined);
    if (!(await this.browser.again(tabId))) await this.browser.enter(tabId);
    return true;
  }

  // --- what happens in the tab ------------------------------------------------------------

  /** A page finished loading in some tab. */
  loaded = (tabId: number): Promise<void> =>
    this.inLine(async () => {
      let run = await this.run();
      if (run?.tabId === tabId && run.step === 'leaving') {
        // On its way there may be other pages. Only a company page that is switched on is ours.
        const site = await this.browser.siteAt(tabId);
        if (!site || placeOf(site).key !== 'company') return;
        // It counts as one of that site: it has to be on, with room for one more today.
        const isFull = (await this.rows()).some(
          (row) => row.site === site && row.stopped === 'limit',
        );
        if (isFull || !(await this.sites()).includes(site)) return;
        run = this.move(run, { step: 'opening', site, fills: 0, isAttached: false });
        await this.keep(run);
      }
      if (run?.tabId === tabId && run.step !== 'telling') {
        const entered = await this.browser.enter(tabId);
        // After the press we wait: the confirmation may still come back to this site.
        if (entered === 'away' && (run.step === 'opening' || run.step === 'filling')) {
          await this.end(run, {
            report: { state: 'needs_you', reason: 'other_site' },
          });
        }
      } else if ((await this.theirs(tabId)) || (await this.helpIn(tabId))) {
        await this.browser.enter(tabId);
      }
    });

  /** The portal opened the company's page in a tab of its own. */
  opened = (tabId: number, fromTab: number): Promise<void> =>
    this.inLine(async () => {
      const run = await this.run();
      if (run?.step === 'leaving' && run.tabId === fromTab) await this.keep({ ...run, tabId });
      const help = await this.helpIn(fromTab);
      // Behind their press on "Apply". Any other link they open is no business of ours.
      if (help && this.led(help, fromTab)) {
        const pressed = help.pressed && { ...help.pressed, tabId };
        await this.keepHelp({ ...help, pressed, tabs: [...help.tabs, tabId] });
      }
    });

  closed = (tabId: number): Promise<void> =>
    this.inLine(async () => {
      const run = await this.run();
      if (run?.tabId === tabId && run.step !== 'telling') await this.gone(run);
      const help = await this.helpIn(tabId);
      if (help) await this.keepHelp({ ...help, tabs: help.tabs.filter((it) => it !== tabId) });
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
    await this.haltHelp();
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
      await this.haltHelp();
      const { gone: _gone, ...others } = KEYS;
      for (const key of Object.values(others)) await this.store.set(key, null);
    });

  // --- where they apply themselves ----------------------------------------------------------

  private helps = async () => (await this.store.get<Help[]>(KEYS.help)) ?? [];
  private helpIn = async (tabId: number) =>
    (await this.helps()).find(({ tabs }) => tabs.includes(tabId)) ?? null;
  /** It ends with the last of its tabs: what it holds is theirs. */
  private async keepHelp(help: Help): Promise<void> {
    const others = (await this.helps()).filter(({ id }) => id !== help.id);
    await this.store.set(KEYS.help, help.tabs.length > 0 ? [help, ...others].slice(0, 3) : others);
  }
  private async haltHelp(): Promise<void> {
    for (const { tabs } of await this.helps()) {
      for (const tabId of tabs) await this.browser.halt(tabId).catch(() => undefined);
    }
  }
  /** Their press in this tab, if the page in front can have come from it. */
  private led({ pressed }: Help, tabId: number): Help['pressed'] {
    return pressed?.tabId === tabId && this.now() - pressed.at < LIMITS.led ? pressed : null;
  }

  private async helpPage(tabId: number, help: Help, isFirst: boolean): Promise<Told> {
    if ((await this.store.get<Pause>(KEYS.pause)) === 'stop') return { do: 'nothing' };
    const site = await this.browser.siteAt(tabId).catch(() => null);
    if (!site || !(await this.sites()).includes(site)) return { do: 'nothing' };
    const led = this.led(help, tabId);
    // Their press may have led to the company's own page. It counts there.
    if (site !== help.site) {
      if (!led || placeOf(site).key !== 'company') return { do: 'nothing' };
      await this.keepHelp({ ...help, site });
      const past = (await this.store.get<Past[]>(KEYS.past)) ?? [];
      await this.store.set(
        KEYS.past,
        past.map((it): Past => (it.id === help.id ? { ...it, site, appliedOn: site } : it)),
      );
    }
    const { title, company, fields, answers, resume, filled } = help;
    return {
      ...{ do: 'help', site, title, company, fields, answers, resume, filled, isFirst },
      led: led && { isSend: led.isSend },
    };
  }

  /** What a page says while they are helped there. */
  private async hearHelp(tabId: number, help: Help, message: FromPage): Promise<Told> {
    switch (message.kind) {
      case 'apply:hello':
        return this.helpPage(tabId, help, false);
      case 'apply:hand': {
        const pressed = { at: this.now(), isSend: message.isSend, tabId };
        await this.keepHelp({ ...help, pressed, filled: message.filled });
        return { do: 'nothing' };
      }
      case 'apply:went':
        return { do: 'kept', isHeard: await this.theySay(help) };
      case 'apply:confirmed': {
        // A company's page that we know, and its own words.
        const past = (await this.store.get<Past[]>(KEYS.past)) ?? [];
        const it = past.find(({ id }) => id === help.id);
        if (it) await this.sentByHand(it, message.proof);
        return { do: 'nothing' };
      }
      default:
        return { do: 'nothing' };
    }
  }

  /** "Yes, it went through", said in the panel. */
  sentAsTheySay = (job: Pick<Past, 'id' | 'site' | 'title' | 'company'>): Promise<void> =>
    this.inLine(async () => void (await this.theySay(job)));

  /** Their word for it, and told as that. False: Rolish did not hear it, so it is asked again. */
  private async theySay(job: Pick<Past, 'id' | 'site' | 'title' | 'company'>): Promise<boolean> {
    const past = (await this.store.get<Past[]>(KEYS.past)) ?? [];
    const { id, site, title, company } = job;
    // After Chrome was closed only Rolish still knows of it.
    const before: Past = past.find((it) => it.id === id) ?? {
      ...{ id, site, title, company, at: this.now(), tabId: null },
      ...{ state: 'needs_you', reason: 'by_hand' },
    };
    if (before.state === 'applied') return true;
    const { appliedOn } = before;
    let after: Past = { ...before, state: 'applied', isTheirWord: true, at: this.now() };
    delete after.detail;
    try {
      await this.rolish.report(id, {
        state: 'sent_by_person',
        ...(appliedOn ? { appliedOn } : {}),
      });
    } catch {
      after = { ...before, detail: 'unheard' };
    }
    const isHeard = after.state === 'applied';
    await this.store.set(
      KEYS.past,
      [after, ...past.filter((it) => it.id !== id)].slice(0, LIMITS.past),
    );
    if (isHeard) {
      await this.done(id, past[0]?.id === id);
    }
    return isHeard;
  }
  /** One that was left to them is through. What had to wait for its page can go on. */
  private async done(id: number, wasLast: boolean): Promise<void> {
    await this.store.set(
      KEYS.help,
      (await this.helps()).filter((it) => it.id !== id),
    );
    if (wasLast && (await this.store.get<Pause>(KEYS.pause)) === 'you') {
      await this.store.set(KEYS.pause, null);
      await this.start(true);
    }
  }

  /** What the page of this tab is to do. Anything unexpected is answered with nothing. */
  hear(tabId: number, message: FromPage): Promise<Told> {
    if (message.kind === 'apply:stop') return this.stop().then(() => ({ do: 'nothing' }));
    return this.inLine(async (): Promise<Told> => {
      const run = await this.run();
      if (run?.step === 'leaving' && run.fromTab === tabId) {
        await this.look(false);
        return { do: 'nothing' };
      }
      if (!run || run.tabId !== tabId || run.step === 'telling') {
        const help = await this.helpIn(tabId);
        if (help) return this.hearHelp(tabId, help, message);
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
          const { reason, questions, detail, form } = message;
          await this.end(run, {
            report: {
              state: 'needs_you',
              reason,
              ...(questions?.length ? { questions } : {}),
            },
            ...(detail ? { detail } : {}),
            ...(form ? { form } : {}),
          });
          return { do: 'nothing' };
        }
        case 'apply:step':
          if (run.step === 'filling') {
            const isAttached = run.isAttached || message.isAttached === true;
            const isWaiting = message.isWaiting ?? false;
            await this.keep({ ...run, at: this.now(), isAttached, isWaiting });
          }
          return { do: 'nothing' };
        case 'apply:away':
          return this.leave(run, tabId, message.href);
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
        case 'apply:hand':
        case 'apply:went': {
          const help = await this.helpIn(tabId);
          return help ? this.hearHelp(tabId, help, message) : { do: 'nothing' };
        }
      }
    });
  }

  /** The portal only shows the job. The form is on the company's own page. */
  private async leave(run: Run, tabId: number, href: string | null): Promise<Told> {
    if (run.step !== 'filling' || placeOf(run.site).key === 'company') return { do: 'nothing' };
    await this.keep(this.move(run, { step: 'leaving', fromTab: tabId }));
    if (href === null) return { do: 'leave' };
    try {
      await this.browser.go(tabId, href);
    } catch {
      await this.end(run, { report: { state: 'needs_you', reason: 'other_site' } });
    }
    return { do: 'nothing' };
  }

  private watch = ({ task, site, until }: Run): Told => ({
    do: 'watch',
    site,
    until,
    fields: task.fields,
    answers: task.answers,
    isResumed: task.resumed,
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
    const { takesFile, isHelped } = APPLY_SITES[run.site];
    let resume: FormFile | null = null;
    try {
      if (takesFile) {
        resume = { name: task.resume.name, data: await this.rolish.pdf(task.resume.url) };
      }
    } catch {
      // They can attach it themselves where they apply themselves.
      if (!isHelped) return this.noResume(run);
    }
    if (isHelped) {
      const { id, title, company, fields, answers } = task;
      const tabs = [run.tabId as number];
      // Chrome keeps ten megabytes for all of it.
      if ((resume?.data.length ?? 0) > MOST_KEPT) resume = null;
      const help: Help = {
        ...{ id, title, company, site: run.site, fields, answers, resume, tabs },
        ...{ pressed: null, filled: 0 },
      };
      await this.keepHelp(help);
      await this.keep(this.move(run, { step: 'filling', fills: run.fills + 1 }));
      return this.helpPage(run.tabId as number, help, true);
    }
    await this.keep(this.move(run, { step: 'filling', fills: run.fills + 1 }));
    return {
      do: 'fill',
      site: run.site,
      company: task.company,
      fields: task.fields,
      answers: task.answers,
      resume,
      isAttached: run.isAttached,
    };
  }

  private async noResume(run: Run): Promise<Told> {
    await this.end(run, { report: { state: 'stopped' }, detail: 'no_resume' });
    return { do: 'nothing' };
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
    // Until the site has confirmed one, the recipe is not trusted with the last press. Rolish says
    // when. The form stays open as it is, and what they send there is seen and told (`sentByHand`).
    const { isSentByHand, isHelped } = APPLY_SITES[run.site];
    // `mayPress` is about the job's own site. Of the page that it led on to, the list says it.
    const mayPress =
      run.site === task.site
        ? task.mayPress
        : (await this.rows()).some((row) => row.site === run.site && row.mayPress);
    if (!mayPress || isSentByHand || isHelped) {
      if (this.isStopped) {
        await this.end(run, { report: { state: 'stopped' } });
        return { do: 'nothing' };
      }
      const reason = isHelped ? 'by_hand' : 'send';
      await this.end(run, { report: { state: 'needs_you', reason } });
      return { do: 'yours' };
    }
    const asking = this.move(run, { step: 'asking' });
    await this.keep(asking);
    try {
      await this.rolish.report(task.id, { state: 'submitting', ...elsewhere(run) });
    } catch (error) {
      const isRefused = error instanceof PanelApiError && error.code === 'conflict';
      // The page that the portal led on to was switched off, or its day is full by now.
      const isElsewhere = isRefused && run.site !== task.site;
      await this.end(
        asking,
        isElsewhere
          ? { report: { state: 'needs_you', reason: 'other_site' } }
          : { report: { state: 'stopped' }, detail: isRefused ? 'refused' : 'not_told' },
      );
      return { do: 'nothing' };
    }
    if (this.isStopped || this.now() > sure) {
      await this.end(asking, { report: { state: 'stopped' } });
      return { do: 'nothing' };
    }
    const until = Math.min(this.now() + LIMITS.confirming, sure);
    await this.remember(task.id, null, elsewhere(run).appliedOn);
    await this.keep(this.move(asking, { step: 'pressed', until }));
    return { do: 'press', until };
  }

  // --- how it ends ------------------------------------------------------------------------

  private async end(run: Run, outcome: Outcome): Promise<void> {
    const { state } = outcome.report;
    const isSiteNamed = state === 'needs_you' || state === 'applied';
    const report = reportSchema.safeParse({
      ...outcome.report,
      ...(isSiteNamed ? elsewhere(run) : {}),
    });
    const safe: Outcome = report.success
      ? { ...outcome, report: report.data }
      : { report: { state: 'unconfirmed' } };
    const isTheirs =
      safe.report.state === 'needs_you' && ['send', 'by_hand'].includes(safe.report.reason);
    if (run.tabId !== null && run.step !== 'pressed' && !isTheirs) {
      await this.browser.halt(run.tabId).catch(() => undefined);
    }
    if (safe.report.state === 'needs_you' && safe.report.reason === 'blocked') {
      // The site said stop. Rolish switches it off when it hears this. Until then it is off here.
      const rows = (await this.rows()).map((row): SiteRow =>
        row.site === run.site ? { ...row, isOn: false, stopped: 'blocked' } : row,
      );
      await this.store.set(KEYS.on, rows);
    }
    if (safe.report.state === 'applied') {
      await this.remember(run.task.id, safe.report.proof, safe.report.appliedOn);
    }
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
  private async remember(id: number, proof?: string | null, appliedOn?: RunnerSite): Promise<void> {
    const gone = await this.unheard();
    if (proof === undefined) delete gone[id];
    else gone[id] = { at: this.now(), proof, ...(appliedOn ? { appliedOn } : {}) };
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
    const { appliedOn } = sent;
    await this.remember(sent.id, proof, appliedOn);
    try {
      await this.rolish.report(sent.id, {
        ...{ state: 'applied', proof },
        ...(appliedOn ? { appliedOn } : {}),
      });
      await this.remember(sent.id);
    } catch {
      // Kept for the next time.
    }
    const past = (await this.store.get<Past[]>(KEYS.past)) ?? [];
    await this.store.set(
      KEYS.past,
      past.map((it): Past => (it.id === sent.id ? { ...it, state: 'applied' } : it)),
    );
    await this.done(sent.id, past[0]?.id === sent.id);
  }
}
