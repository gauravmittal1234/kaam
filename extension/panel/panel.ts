/**
 * The side panel: what it knows, what it asks Rolish for, and which screen is shown. The screens
 * themselves are in `screen-*.ts`.
 */
import { ROLISH_ORIGIN } from '../src/config';
import { h } from '../src/dom';
import { PanelApi, PanelApiError } from './api';
import { CONNECT_PAGE, PAIRING_CODE_PATTERN, type JobView } from './contract';
import { icon, mark, wordmark } from './draw';
import { allowedSites } from './apply/allowed';
import { ApplyApi } from './apply/api';
import type { FromPanel } from './apply/messages';
import { originsOf } from './apply/sites';
import { KEYS } from './apply/state';
import { button, indiaDay, notice, skeleton, type Child } from './parts';
import { answersScreen, todayScreen } from './screen-day';
import { applyScreen, applyStrip } from './screen-apply';
import { jobBar, jobScreen } from './screen-job';
import { personBar, personScreen } from './screen-person';
import { connectScreen, idleScreen, nothingScreen } from './screen-start';
import {
  ACCOUNT_KEY,
  emptyPerson,
  missingIn,
  newState,
  relationOf,
  type Account,
  type Panel,
  type State,
  type Tab,
  type Writing,
} from './state';
import { askForSites, hasSites, readTab, visitKey, type Visit } from './visit';

const top = document.getElementById('top') as HTMLElement;
const app = document.getElementById('app') as HTMLElement;
const bar = document.getElementById('bar') as HTMLElement;
const statusLine = document.getElementById('status') as HTMLElement;

const state: State = newState();
let windowId = -1;
let isMenuOpen = false;
/** Per tab: what runs there, and the number of its last request. Only the latest may answer. */
const running: Record<Tab, string | null> = {
  page: null,
  today: null,
  answers: null,
  apply: null,
};
const turns: Record<Tab, number> = { page: 0, today: 0, answers: 0, apply: 0 };
const problems: Record<Tab, State['problem']> = {
  page: null,
  today: null,
  answers: null,
  apply: null,
};

const api = new PanelApi(ROLISH_ORIGIN, async () => state.account?.token ?? null);
const applyApi = new ApplyApi(ROLISH_ORIGIN, async () => state.account?.token ?? null);
const go = (path: string) => void chrome.tabs.create({ url: `${ROLISH_ORIGIN}${path}` });
const say = (words: string) => {
  statusLine.textContent = words;
};

/** Run one piece of work for a tab. It takes the place of the one before it there. */
async function run(
  tab: Tab,
  name: string,
  work: (isCurrent: () => boolean) => Promise<void>,
  canRepeat = false,
): Promise<void> {
  turns[tab] += 1;
  const mine = turns[tab];
  const isCurrent = () => mine === turns[tab];
  const token = state.account?.token;
  running[tab] = name;
  problems[tab] = null;
  render();
  try {
    await work(isCurrent);
  } catch (error) {
    if (token && error instanceof PanelApiError && error.code === 'unauthorised') {
      await forget(token);
    }
    if (isCurrent()) {
      const text =
        error instanceof PanelApiError ? error.message : 'Something went wrong. Try again.';
      const isPassing =
        canRepeat ||
        (error instanceof PanelApiError && ['network', 'bad_response'].includes(error.code));
      problems[tab] = {
        text,
        again: isPassing ? () => void run(tab, name, work, canRepeat) : null,
      };
      say(text);
    }
  }
  if (!isCurrent()) return;
  running[tab] = null;
  render();
}

/** Drop a token that no longer works, and only that one: another window may hold a new one. */
async function forget(token: string): Promise<void> {
  const kept = await chrome.storage.local.get(ACCOUNT_KEY);
  if ((kept[ACCOUNT_KEY] as Account | undefined)?.token === token) {
    await chrome.storage.local.remove(ACCOUNT_KEY);
  }
  if (state.account?.token === token) setAccount(null);
}

/** Another account, or none: nothing of the one before stays on the screen. */
function setAccount(account: Account | null): void {
  Object.assign(state, {
    ...{ account, view: null, found: null, today: null, answers: null, answersFor: null },
    ...{ pay: null, writing: null, open: null, code: '' },
    apply: { ...state.apply, list: null, listAt: 0, notYet: [] },
  });
  isMenuOpen = false;
}

// --- this page ------------------------------------------------------------------------------

/** Start from what was read. What was typed for the page before does not carry over. */
function take(visit: Visit | null): void {
  const reading = visit?.reading ?? null;
  const person = reading?.person ?? null;
  const read = person
    ? emptyPerson({
        ...person,
        relation: relationOf(person.title),
        isEmailFromPost: reading?.kind === 'post' && person.email !== '',
      })
    : null;
  turns.page += 1;
  running.page = null;
  problems.page = null;
  clearTimeout(lookUpSoon);
  isJobPicked = false;
  Object.assign(state, {
    ...{ visit, hasMoved: false, view: null, found: null, writing: null, open: null, target: '' },
    draft: reading?.job ? structuredClone(reading.job) : null,
    poster: reading?.kind === 'profile' ? null : read,
    isPosterKept: true,
    newPerson: (reading?.kind === 'profile' ? read : null) ?? emptyPerson(),
    appliedOn: '',
    isEditing: reading?.job
      ? reading.kind === 'post' || missingIn(reading.job).length > 0
      : reading?.kind === 'profile' && !(read?.name && read.title && read.company),
  });
  if (visit?.status === 'done') state.tab = 'page';
  if (!state.account) return render();
  if (reading?.kind === 'profile') lookUp();
  else if (state.draft && missingIn(state.draft).length === 0) look();
  else render();
}

const showView = (view: JobView) => {
  const isSaved = view.job !== null && view.job.state === 'saved';
  Object.assign(state, { view, isEditing: isSaved ? false : state.isEditing });
  // Who raised the post is the first to offer when the job was saved without them.
  const { poster } = state;
  if (isSaved && poster && !view.job?.people.some(({ name }) => name === poster.name)) {
    if (!state.newPerson.name) state.newPerson = { ...poster };
  }
};

const missingLine = 'Add the job title, the company and what the job asks for first.';
function look(): void {
  const { draft } = state;
  if (!draft) return;
  if (missingIn(draft).length > 0) {
    problems.page = { text: missingLine, again: null };
    return render();
  }
  void run('page', 'look', async (isCurrent) => {
    const view = await api.look(draft);
    if (isCurrent()) showView(view);
  });
}

let lookUpSoon: ReturnType<typeof setTimeout> | undefined;
let isJobPicked = false;
function lookUp(): void {
  clearTimeout(lookUpSoon);
  const { profileUrl } = state.newPerson;
  if (!profileUrl) return render();
  void run('page', 'person', async (isCurrent) => {
    const found = await api.person(profileUrl, state.newPerson.company);
    if (!isCurrent()) return;
    state.found = found;
    // Only a job at their own company is suggested. Any other is for the person to choose.
    if (!isJobPicked) state.target = String(found.here[0]?.roleId ?? '');
    const { newPerson } = state;
    if (!found.person) return;
    newPerson.name ||= found.person.name;
    newPerson.company ||= found.person.companyName ?? '';
    newPerson.title ||= found.person.position ?? '';
  });
}

/** One change to the job that is shown, with the answer drawn in its place. */
const change = (name: string, work: () => Promise<JobView>, done: string, after?: () => void) =>
  void run('page', name, async (isCurrent) => {
    const view = await work();
    state.today = null;
    if (!isCurrent()) return;
    showView(view);
    after?.();
    say(done);
    // Where the job stands is said at the top: it is brought into sight when it changes.
    if (name === 'save' || name === 'applied' || name === 'state') {
      state.writing = null;
      app.scrollTop = 0;
    }
  });

/** Bring something that has just opened into sight, and start in its first field. */
function reveal(id: string): void {
  const part = document.getElementById(id);
  part?.scrollIntoView({ block: 'nearest' });
  part?.querySelector<HTMLElement>('input[type=text],textarea')?.focus({ preventScroll: true });
}

function write(writing: Omit<Writing, 'words' | 'kind'>): void {
  state.writing = { ...writing, kind: 'note', words: null };
  void run('page', 'words', async (isCurrent) => {
    const words = await api.message({
      name: writing.name,
      relation: writing.relation,
      roleId: writing.roleId,
    });
    if (isCurrent() && state.writing) state.writing = { ...state.writing, words };
  }).then(() => reveal('words'));
}

// --- the panel, as the screens see it ---------------------------------------------------------

const panel: Panel = {
  state,
  set: (part) => {
    Object.assign(state, part);
    render();
  },
  show: (part, id) => {
    Object.assign(state, part);
    render();
    reveal(id);
  },
  go,
  openLink: (address) => void chrome.tabs.create({ url: address }),
  copy: (key, text) => {
    navigator.clipboard.writeText(text).then(
      () => {
        state.copied = key;
        say('Copied');
        render();
        setTimeout(() => {
          if (state.copied !== key) return;
          state.copied = null;
          render();
        }, 2000);
      },
      () => say('It could not be copied. Select the words and copy them yourself.'),
    );
  },
  pair: (code) => {
    if (!PAIRING_CODE_PATTERN.test(code)) {
      problems.page = { text: 'This code is not right. Copy it again from Rolish.', again: null };
      return render();
    }
    void run('page', 'pair', async () => {
      const { token, accountLabel } = await api.pair(code, browserName());
      const account: Account = { token, label: accountLabel };
      await chrome.storage.local.set({ [ACCOUNT_KEY]: account });
      setAccount(account);
      say(`Connected as ${accountLabel}`);
      take(state.visit);
    });
  },
  readAgain: () => {
    void (async () => {
      const [tab] = await chrome.tabs.query({ active: true, windowId });
      if (tab?.id !== undefined) await readTab(windowId, tab.id);
    })();
  },
  allowSites: () => {
    void askForSites().then((isAllowed) => {
      state.hasSites = isAllowed;
      if (isAllowed) panel.readAgain();
    });
  },
  byHand: () => {
    const reading = state.visit?.reading;
    state.draft = {
      ...{ title: '', company: '', places: '', workMode: 'unstated', jobType: 'unstated' },
      ...{ pay: '', experience: '', description: '', link: reading?.url ?? '' },
      source: {
        site: reading?.site || 'the web',
        url: reading?.url ?? '',
        isPost: false,
        howToApply: '',
      },
    };
    state.isEditing = true;
    render();
    document.getElementById('f-title')?.focus();
  },
  look,
  openJob: (roleId) => change('look', () => api.open(roleId), 'Opened'),
  saveJob: () => {
    const { draft, poster, isPosterKept } = state;
    if (!draft) return;
    if (missingIn(draft).length > 0) {
      state.isEditing = true;
      problems.page = { text: missingLine, again: null };
      render();
      document.querySelector<HTMLElement>('[data-missing] input,[data-missing] textarea')?.focus();
      return;
    }
    // A job they chose as "that one" is kept as that one, not by the address of this page.
    const chosen = state.view?.job;
    const isChosen = chosen && state.view?.job?.roleId === chosenRole;
    change(
      'save',
      async () => {
        if (!isChosen) return api.saveJob(draft, isPosterKept ? poster : null);
        const view = await api.setState(chosen.roleId, 'saved');
        return poster && isPosterKept ? api.putPerson(chosen.roleId, poster) : view;
      },
      'Saved',
    );
  },
  setJobState: (next) => {
    const roleId = state.view?.job?.roleId;
    if (roleId) {
      change(
        'state',
        () => api.setState(roleId, next),
        next === 'dismissed' ? 'Put aside' : 'Saved',
      );
    }
  },
  setApplied: (on) => {
    const { draft, view, isPosterKept, poster } = state;
    if (!draft) return;
    if (!view?.job && missingIn(draft).length > 0) return panel.saveJob();
    change(
      'applied',
      async () => {
        // Applied before it was saved: it is saved first, so that nothing has to be done twice.
        const job = view?.job ?? (await api.saveJob(draft, isPosterKept ? poster : null)).job;
        if (!job)
          throw new PanelApiError('bad_response', 'This job could not be saved. Try again.');
        return api.setApplied(job.roleId, on, draft.source.site);
      },
      on ? 'Marked as applied' : 'Undone',
      () => Object.assign(state, { open: null }),
    );
  },
  addPersonToJob: () => {
    const roleId = state.view?.job?.roleId;
    const person = { ...state.newPerson, name: state.newPerson.name.trim() };
    if (!roleId || !person.name) return;
    change(
      'put',
      () => api.putPerson(roleId, person),
      `${person.name} added`,
      () => {
        Object.assign(state, { open: null, newPerson: emptyPerson(), poster: null });
      },
    );
  },
  removePerson: (personId) => {
    const roleId = state.view?.job?.roleId;
    if (!roleId) return;
    change(
      'remove',
      async () => {
        await api.closePerson(personId, 'removed');
        return api.open(roleId);
      },
      'Removed',
    );
  },
  pickJob: (roleId) => {
    isJobPicked = true;
    state.target = roleId;
    render();
  },
  nameCompany: (company) => {
    state.newPerson.company = company;
    clearTimeout(lookUpSoon);
    // Not while they are still typing.
    lookUpSoon = setTimeout(() => {
      if (state.found && !running.page) lookUp();
    }, 700);
  },
  addToJob: () => {
    const person = { ...state.newPerson, name: state.newPerson.name.trim() };
    const roleId = Number(state.target);
    if (!roleId || !person.name) return;
    void run('page', 'put', async (isCurrent) => {
      await api.putPerson(roleId, person);
      state.today = null;
      const found = await api.person(person.profileUrl, person.company);
      if (!isCurrent()) return;
      state.found = found;
      say(`${person.name} added`);
      write({ name: person.name, relation: person.relation, roleId });
    });
  },
  addToNetwork: () => {
    const { profileUrl, title, company, ...rest } = state.newPerson;
    const name = rest.name.trim();
    if (!name) return;
    void run('page', 'put', async (isCurrent) => {
      const found = await api.savePerson({ profileUrl, name, company, position: title });
      if (!isCurrent()) return;
      state.found = found;
      say(`${name} is in your network`);
      write({ name, relation: 'network', roleId: null });
    });
  },
  write,
  loadToday: () =>
    void run('today', 'today', async (isCurrent) => {
      const today = await api.today();
      if (isCurrent()) state.today = today;
    }),
  personDone: (personId) =>
    void run('today', 'done', async (isCurrent) => {
      await api.closePerson(personId, 'done');
      const today = await api.today();
      if (isCurrent()) state.today = today;
      say('Done');
    }),
  loadAnswers: (roleId) => {
    state.answersFor = roleId;
    void run('answers', 'answers', async (isCurrent) => {
      const answers = await api.answers(roleId);
      if (isCurrent()) state.answers = answers;
    });
  },
  showPay: () =>
    void run('answers', 'pay', async (isCurrent) => {
      const { items } = await api.pay();
      if (isCurrent()) state.pay = items;
    }),
  downloadResume: () =>
    void run('answers', 'resume', async () => {
      const { file, name } = await api.resume();
      const address = URL.createObjectURL(file);
      h('a', { href: address, download: name }).click();
      setTimeout(() => URL.revokeObjectURL(address), 10_000);
      say('Your resume is in your downloads');
    }),
  allowPlace: (place) => {
    // Chrome asks its own question. Nothing is awaited before it.
    void chrome.permissions
      .request({ origins: originsOf(place) })
      .catch(() => false)
      .then(async (isAllowed) => {
        await readApplying();
        render();
        say(isAllowed ? `${place.name}: allowed` : `${place.name}: not allowed`);
        if (isAllowed) tellRunner('apply:look');
      });
  },
  askRolish: () => loadList(),
  wentThrough: ({ id, site, title, company }) =>
    void chrome.runtime
      .sendMessage({
        kind: 'apply:sent',
        job: { id, site, title, company },
      } satisfies FromPanel)
      .catch(() => undefined),
  notYet: (id) => {
    state.apply.notYet = [...state.apply.notYet, id];
    render();
  },
  stopApplying: () => tellRunner('apply:stop'),
  goOnApplying: () => tellRunner('apply:go'),
  showTab: (tabId) => void chrome.tabs.update(tabId, { active: true }).catch(() => undefined),
};
const tellRunner = (kind: 'apply:stop' | 'apply:go' | 'apply:look') =>
  void chrome.runtime.sendMessage({ kind } satisfies FromPanel).catch(() => undefined);
/** What the runner wrote down. It is the only one that writes it. */
async function readApplying(): Promise<void> {
  const [session, local, allowed] = await Promise.all([
    chrome.storage.session.get([KEYS.run, KEYS.past, KEYS.restore, KEYS.restored]),
    chrome.storage.local.get(KEYS.pause),
    allowedSites(),
  ]);
  Object.assign(state.apply, {
    run: session[KEYS.run] ?? null,
    restore: session[KEYS.restore] ?? null,
    restored: session[KEYS.restored] ?? null,
    past: session[KEYS.past] ?? [],
    pause: local[KEYS.pause] ?? null,
    allowed,
  });
}
const askList = async (isCurrent: () => boolean) => {
  const list = await applyApi.list().catch(() => null);
  if (!isCurrent()) return;
  const onIn = (it: typeof list) => String(it?.sites.map(({ site, isOn }) => isOn && site));
  const isChanged = list !== null && onIn(list) !== onIn(state.apply.list);
  Object.assign(state.apply, { list, listAt: Date.now() });
  // Approved, answered or switched on a moment ago: it need not wait for the runner's next look.
  const isDue = list?.waiting.length || list?.restore?.state === 'due';
  const isBusy = state.apply.run ?? state.apply.restore;
  if ((isChanged || isDue) && !isBusy) tellRunner('apply:look');
};
for (const changed of [chrome.permissions.onAdded, chrome.permissions.onRemoved]) {
  changed.addListener(() => void readApplying().then(render));
}
const loadList = () =>
  void run('apply', 'apply', askList).then(() => {
    if (!isAskedAgain) return;
    isAskedAgain = false;
    lookAgain();
  });
/** They came back while the last answer was still on its way: it may be old already. */
let isAskedAgain = false;
/** They may have answered or approved something in Rolish in the meantime. */
const lookAgain = () => {
  if (state.tab !== 'apply' || !state.account || document.hidden) return;
  if (running.apply) return void (isAskedAgain = true);
  const { token } = state.account;
  void askList(() => state.account?.token === token).then(render);
};
window.addEventListener('focus', lookAgain);
document.addEventListener('visibilitychange', lookAgain);
/** The job they picked instead of the one on the page. */
let chosenRole: number | null = null;
const openChosen = panel.openJob;
panel.openJob = (roleId) => {
  chosenRole = roleId;
  openChosen(roleId);
};

function browserName(): string {
  const { userAgentData, userAgent } = navigator as Navigator & {
    userAgentData?: { platform: string };
  };
  const system = userAgentData?.platform || (/Mac/.test(userAgent) ? 'macOS' : '');
  const brand = /\bEdg\//.test(userAgent) ? 'Edge' : 'Chrome';
  return `${brand}${system ? ` on ${system}` : ''}, side panel`.slice(0, 60);
}

// --- drawing ----------------------------------------------------------------------------------

const TABS: readonly (readonly [Tab, string])[] = [
  ['page', 'This page'],
  ['today', 'Today'],
  ['answers', 'Answers'],
  ['apply', 'Apply'],
];

function openTab(tab: Tab): void {
  state.tab = tab;
  state.copied = null;
  // Pay is asked for each time it is to be seen.
  state.pay = null;
  if (tab === 'today') panel.loadToday();
  else if (tab === 'apply') loadList();
  else if (tab === 'answers' && !state.answers) {
    // The job on the page is the one they are most likely filling a form for.
    panel.loadAnswers(state.view?.job?.state === 'saved' ? state.view.job.roleId : null);
  } else render();
}

function moveTab(event: Event): void {
  const { key } = event as KeyboardEvent;
  const step = key === 'ArrowRight' ? 1 : key === 'ArrowLeft' ? -1 : 0;
  if (!step) return;
  event.preventDefault();
  const at = TABS.findIndex(([tab]) => tab === state.tab);
  const next = TABS[(at + step + TABS.length) % TABS.length]?.[0] ?? 'page';
  openTab(next);
  document.getElementById(`t-${next}`)?.focus();
}

function drawTop(): void {
  const { account, tab } = state;
  // Connecting shows the logo once, large, on its own page.
  top.hidden = !account;
  top.replaceChildren(
    h(
      'div',
      { class: 'brand' },
      h('span', { class: 'logo' }, mark(), wordmark(), h('span', { class: 'hidden' }, 'Rolish')),
      account
        ? h(
            'button',
            {
              type: 'button',
              id: 'b-account',
              class: 'account',
              'aria-expanded': String(isMenuOpen),
              'aria-label': `Connected as ${account.label}`,
              onclick: () => {
                isMenuOpen = !isMenuOpen;
                render();
              },
            },
            account.label.charAt(0).toUpperCase() + account.label.slice(1),
            icon('down'),
          )
        : null,
    ),
  );
  if (!account) return;
  if (isMenuOpen) {
    top.append(
      h(
        'div',
        { class: 'menu' },
        button('Open Rolish', () => go('/home'), { look: 'quiet', icon: 'external', key: 'home' }),
        button('Connected browsers', () => go(CONNECT_PAGE), {
          look: 'quiet',
          icon: 'gear',
          key: 'browsers',
        }),
        button('Disconnect', disconnect, { look: 'quiet', icon: 'exit', key: 'disconnect' }),
      ),
    );
  }
  top.append(
    h(
      'div',
      { class: 'tabs', role: 'tablist', 'aria-label': 'Rolish', onkeydown: moveTab },
      ...TABS.map(([name, label]) =>
        h(
          'button',
          {
            type: 'button',
            role: 'tab',
            id: `t-${name}`,
            'aria-selected': String(tab === name),
            'aria-controls': 'app',
            tabindex: tab === name ? '0' : '-1',
            onclick: () => openTab(name),
          },
          label,
        ),
      ),
    ),
  );
  // On every tab, for as long as something runs.
  const strip = applyStrip(panel);
  if (strip) top.append(strip);
}

function disconnect(): void {
  const token = state.account?.token;
  if (!token) return;
  // The browser forgets first: it works offline too. The web page lists what is still connected.
  void api
    .revoke()
    .catch(() => undefined)
    .then(() => forget(token))
    .then(() => {
      say('Disconnected');
      render();
    });
}

function pageScreen(): Child[] {
  const { visit, draft, hasMoved } = state;
  const moved = hasMoved
    ? h(
        'div',
        { class: 'moved' },
        h('span', {}, 'You are on another page'),
        button('Read this one', panel.readAgain, { look: 'quiet', key: 'read' }),
      )
    : null;
  if (draft) return [moved, ...jobScreen(panel)];
  if (!visit) return idleScreen();
  if (visit.status === 'reading') return [skeleton('title', 'line', 'box', 'line', 'short')];
  if (visit.status === 'blocked') return nothingScreen(panel, 'blocked');
  const { reading } = visit;
  if (reading?.kind === 'profile') return [moved, ...personScreen(panel)];
  return [
    moved,
    ...nothingScreen(
      panel,
      reading?.kind === 'list' || reading?.kind === 'off' ? reading.kind : 'unknown',
    ),
  ];
}

function screen(): Child[] {
  if (!state.account) return connectScreen(panel);
  if (state.tab === 'today') return todayScreen(panel);
  if (state.tab === 'apply') return applyScreen(panel);
  return state.tab === 'answers' ? answersScreen(panel) : pageScreen();
}
function foot(): Child[] {
  if (!state.account || state.tab !== 'page') return [];
  if (state.draft) return jobBar(panel);
  return state.visit?.reading?.kind === 'profile' ? personBar(panel) : [];
}

let shown = '';
/** Draw what is so now. Focus, the cursor, what is unfolded and the scroll stay where they were. */
function render(): void {
  const tab: Tab = state.account ? state.tab : 'page';
  state.busy = running[tab];
  state.problem = problems[tab];
  const active = document.activeElement as HTMLInputElement | null;
  const focused = active?.id ?? '';
  const caret = active && 'selectionStart' in active ? active.selectionStart : null;
  const unfolded = [...app.querySelectorAll('details[open] > summary')].map(({ id }) => id);
  const { scrollTop } = app;
  const now = `${state.account ? tab : 'connect'}:${state.visit?.at ?? 0}`;

  drawTop();
  const { problem } = state;
  app.replaceChildren(
    ...[
      problem
        ? notice(
            'bad',
            'alert',
            h('p', {}, problem.text),
            problem.again
              ? button('Try again', problem.again, { look: 'quiet', key: 'again' })
              : null,
          )
        : null,
      ...screen(),
    ].filter((part): part is Node | string => Boolean(part)),
  );
  app.setAttribute('aria-busy', String(state.busy !== null));
  app.classList.toggle('enter', now !== shown);
  bar.replaceChildren(...foot().filter((part): part is Node | string => Boolean(part)));

  for (const id of unfolded) {
    document.getElementById(id)?.parentElement?.setAttribute('open', '');
  }
  app.scrollTop = now === shown && !problem ? scrollTop : 0;
  shown = now;
  if (!focused || document.activeElement?.id === focused) return;
  const again = document.getElementById(focused) as HTMLInputElement | null;
  again?.focus({ preventScroll: true });
  if (again && caret !== null && /^(text|)$/.test(again.type)) {
    again.setSelectionRange?.(caret, caret);
  }
}

// --- what comes from outside the panel ----------------------------------------------------------

chrome.storage.onChanged.addListener((changes, area) => {
  const visit = area === 'session' ? changes[visitKey(windowId)] : undefined;
  if (visit) {
    chosenRole = null;
    take((visit.newValue as Visit | undefined) ?? null);
  }
  if ([KEYS.run, KEYS.past, KEYS.pause, KEYS.restore].some((key) => changes[key])) {
    const idOf = (it: unknown) => (it as { task: { id: number } } | undefined)?.task.id;
    const { [KEYS.run]: ran, [KEYS.past]: ended } = changes;
    // One has begun or ended, so what waits is no longer what was read.
    const isPut = changes[KEYS.restore] && !changes[KEYS.restore]?.newValue;
    const isOver = ended !== undefined || isPut || idOf(ran?.oldValue) !== idOf(ran?.newValue);
    void readApplying().then(() => {
      if (state.tab === 'apply' && isOver) loadList();
      else render();
    });
  }
  const kept = area === 'local' ? changes[ACCOUNT_KEY] : undefined;
  if (kept) {
    const account = (kept.newValue as Account | undefined) ?? null;
    if (account?.token === state.account?.token) return;
    setAccount(account);
    take(state.visit);
  }
});

/** Only which tab is in front, never what is on it: the panel then says whose page it shows. */
const moved = (hasMoved: boolean) => {
  if (state.hasMoved === hasMoved || !state.visit) return;
  state.hasMoved = hasMoved;
  if (state.tab === 'page') render();
};
chrome.tabs.onActivated.addListener((tab) => {
  if (tab.windowId === windowId) moved(tab.tabId !== state.visit?.tabId);
});
chrome.tabs.onUpdated.addListener((tabId, change) => {
  if (tabId === state.visit?.tabId && change.status === 'loading') moved(true);
});
// A press anywhere else puts the menu away.
document.addEventListener('pointerdown', (event) => {
  if (!isMenuOpen || (event.target as Element).closest('.menu, .account')) return;
  isMenuOpen = false;
  top.querySelector('.menu')?.remove();
  top.querySelector('.account')?.setAttribute('aria-expanded', 'false');
});
document.addEventListener('keydown', (event) => {
  if (event.key !== 'Escape' || !(isMenuOpen || state.open)) return;
  isMenuOpen = false;
  state.open = null;
  render();
});

void (async () => {
  windowId = (await chrome.windows.getCurrent()).id ?? -1;
  const key = visitKey(windowId);
  const [kept, visits] = await Promise.all([
    chrome.storage.local.get(ACCOUNT_KEY),
    chrome.storage.session.get(key),
  ]);
  await readApplying();
  state.hasSites = await hasSites();
  state.account = (kept[ACCOUNT_KEY] as Account | undefined) ?? null;
  state.appliedOn = indiaDay();
  take((visits[key] as Visit | undefined) ?? null);
})();
