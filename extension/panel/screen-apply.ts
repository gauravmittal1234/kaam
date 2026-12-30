import { h } from '../src/dom';
import type { Need, RunnerSite } from './apply/contract';
import type { Question } from './apply/match';
import type { Detail } from './apply/messages';
import type { ApplyList } from './apply/api';
import { APPLY_SITES, placeOf, PLACES_HERE, type Place } from './apply/sites';
import type { Past, Restored, Run } from './apply/state';
import { button, company, facts, notice, section, type Child } from './parts';
import type { Applying, Panel } from './state';

/** Where approved applications are kept, and where a form's questions are answered. */
const READY_PAGE = '/ready';
/** The one switch for each site, with its rules. */
const SITES_PAGE = '/ready/sites';

function stepOf(run: Run): string {
  const { spoken } = placeOf(run.site);
  if (run.waits === 'code') return 'The page asks for a code. Type it there';
  if (run.waits) return 'The page asks for a check. Do it there';
  if (run.step === 'opening') return `Opening ${spoken}`;
  if (run.isWaiting) return 'Press the button on the page to go on';
  if (run.step === 'updating') return 'Putting this resume on your Naukri profile';
  if (run.step === 'filling') return 'Filling in the form';
  if (run.step === 'leaving') return 'Going to the company page';
  if (run.step === 'asking') return 'About to send';
  if (run.step === 'pressed') {
    return run.task.resumed ? 'Carrying on where it stopped' : `Waiting for ${spoken} to confirm`;
  }
  return 'Telling Rolish how it went';
}

const PUTTING = {
  usual: 'Putting your usual resume back',
  try: 'Trying one resume update',
} as const;
const PUT = {
  usual: 'Your usual resume is back on Naukri.',
  try: 'The resume update works. Look at it on Naukri, then go on in Rolish.',
} as const;
type Failed = NonNullable<Restored['reason']>;
const NOT_PUT: Record<Failed, string> = {
  sign_in: 'Sign in on Naukri first.',
  captcha: 'Naukri asks for a check that you are a person.',
  code: 'Naukri asks for a code.',
  changed_page: 'Naukri did not show the new file.',
  blocked: 'Naukri said stop, so Rolish switched it off.',
};

/** Stop is in sight on every tab while something runs. */
export function applyStrip(panel: Panel): Node | null {
  const { run, restore } = panel.state.apply;
  if (!run && restore) {
    return h(
      'div',
      { class: 'strip' },
      h('span', {}, h('b', {}, PUTTING[restore.task.purpose])),
      button('Stop', panel.stopApplying, { look: 'quiet', key: 'stop' }),
    );
  }
  if (!run) return null;
  return h(
    'div',
    { class: 'strip' },
    h('span', {}, h('b', {}, `Applying to ${run.task.company}`)),
    button(run.isStopping ? 'Stopping after this' : 'Stop', panel.stopApplying, {
      look: 'quiet',
      key: 'stop',
      disabled: run.isStopping,
      label: `Stop applying to ${run.task.company}`,
    }),
  );
}

const DETAILS: Partial<Record<Detail, string>> = {
  by_hand: 'The form asks for something Rolish cannot put in. Finish it there.',
  over: 'This job takes no more applications.',
  slow: 'The page took too long. Look at it, then try again in Rolish.',
  no_resume: 'Your resume could not be attached. Nothing was sent.',
  cut: 'It was cut off before sending. Nothing was sent.',
  refused: 'Rolish said not to send this one now. Nothing was sent.',
  not_told: 'Rolish could not be reached, so nothing was sent.',
  closed: 'The tab was closed.',
  unheard: 'Rolish did not hear it. Press Yes again.',
};
const NEEDED: Record<Need, string> = {
  sign_in: 'Sign in there, then go on.',
  captcha: 'The page asks for a check that you are a person. Do it there.',
  code: 'The page asks for a code. Type it there.',
  other_site: 'This job is applied for on another site. Open it and apply there.',
  send: 'Filled in. Check the page, then press send yourself.',
  by_hand: 'Apply there yourself. Did it go through?',
  question: 'The form asks something only you can answer.',
  changed_page: 'The page is not what Rolish knows. Apply there yourself.',
  resume_not_updated: 'Naukri does not show the new resume. Nothing was sent.',
  blocked: 'The site said stop, so Rolish switched it off.',
};
function said(past: Pick<Past, 'state' | 'reason' | 'detail' | 'isTheirWord'>): string {
  const detail = past.detail && DETAILS[past.detail];
  if (past.state === 'applied') return past.isTheirWord ? 'Applied, as you said' : 'Applied';
  if (past.state === 'unconfirmed') {
    return 'Could not confirm. Look on the site before you try again.';
  }
  if (detail) return detail;
  return past.reason ? NEEDED[past.reason] : 'Stopped. Nothing was sent.';
}

const questions = (list: readonly Question[]) =>
  h(
    'ul',
    { class: 'asked' },
    ...list
      .slice(0, 5)
      .map(({ question, options }) =>
        h(
          'li',
          {},
          h('b', {}, question),
          options?.length ? h('small', {}, options.slice(0, 8).join(' · ')) : null,
        ),
      ),
    list.length > 5 ? h('li', {}, h('small', {}, `${list.length - 5} more`)) : null,
  );

const job = (it: { title: string; company: string; site: RunnerSite }, ...more: Child[]) =>
  h(
    'li',
    {},
    company(it.company),
    h(
      'div',
      {},
      h('b', {}, it.title),
      h('p', {}, facts(it.company, placeOf(it.site).row)),
      ...more,
    ),
  );

type Stopped = NonNullable<ApplyList['sites'][number]['stopped']>;
const STOPPED: Record<Stopped, string> = {
  blocked: 'Stopped: the site said stop. See it in Rolish.',
  limit: 'Enough for today. It goes on tomorrow.',
  sign_in: 'Stopped: sign in there first.',
  send: 'Waits until you have sent the open one.',
  off: 'Stopped in Rolish.',
};
/** One place that is on in Rolish, or that the site itself has stopped. */
interface Line {
  place: Place;
  /** Of its sites, those that are on. */
  on: RunnerSite[];
  isAllowed: boolean;
  words: string;
}
function linesOf({ list, allowed }: Applying): Line[] {
  return PLACES_HERE.flatMap((place): Line[] => {
    const rows = (list?.sites ?? []).filter(
      ({ site, isOn, stopped }) => place.sites.includes(site) && (isOn || stopped === 'blocked'),
    );
    if (rows.length === 0) return [];
    const on = rows.filter(({ isOn }) => isOn).map(({ site }) => site);
    const ready = rows.find(({ stopped }) => stopped === null);
    // Company pages are three systems with a day of their own. Nobody has to know that.
    const used = rows.length === 1 && ready?.usedToday ? ready : null;
    const { isHelped, isSentByHand } = APPLY_SITES[place.sites[0] as RunnerSite];
    const words = !ready
      ? STOPPED[rows[0]?.stopped as Stopped]
      : isHelped
        ? 'Ready. You apply, Rolish helps you fill in.'
        : isSentByHand
          ? 'Ready. You press send.'
          : ready.mayPress
            ? 'Ready.'
            : 'Ready. You send the first one.';
    const today = used ? ` ${used.usedToday} of ${used.perDay} today.` : '';
    const isAllowed = on.every((site) => allowed.includes(site));
    return [{ place, on, isAllowed, words: words + today }];
  });
}
const siteRow = (panel: Panel, { place, on, isAllowed, words }: Line): Node =>
  h(
    'li',
    { class: 'site' },
    h(
      'div',
      {},
      h('b', {}, place.name),
      h('small', {}, isAllowed ? words : 'Chrome has not allowed it yet.'),
    ),
    isAllowed
      ? null
      : button('Allow in Chrome', () => panel.allowPlace({ name: place.name, sites: on }), {
          look: 'line',
          key: `allow-${place.key}`,
          label: `Allow ${place.name} in Chrome`,
        }),
  );

export function applyScreen(panel: Panel): Child[] {
  const { run, restore, restored, past, pause, list, listAt, notYet } = panel.state.apply;
  const { copied } = panel.state;
  const lines = linesOf(panel.state.apply);
  const isOn = lines.length > 0;
  // Rolish knows what still needs them. What ended here since it said so is newer, and only this
  // browser knows the tab, and what it could not confirm.
  const known = (id: number) => past.find((it) => it.id === id);
  const listed = (list?.needsYou ?? [])
    .filter(({ id }) => id !== run?.task.id)
    .filter(({ id }) => !['applied', 'unconfirmed'].includes(known(id)?.state ?? ''))
    .map((it) => {
      const { tabId = null, detail, form } = known(it.id) ?? {};
      return { ...it, state: 'needs_you' as const, tabId, detail, form };
    });
  const here = past.filter(
    ({ id, state, at }) =>
      state === 'unconfirmed' ||
      (state === 'needs_you' &&
        (!list || at > listAt) &&
        !listed.some((it) => it.id === id) &&
        id !== run?.task.id),
  );
  const needing = [...here, ...listed];
  const waiting = (list?.waiting ?? []).filter(({ id }) => id !== run?.task.id);
  const ended = past.filter(({ state }) => state === 'applied' || state === 'stopped');
  const answer = (id: number) =>
    button('Answer in Rolish', () => panel.go(READY_PAGE), { look: 'quiet', key: `answer-${id}` });

  const copyForm = (id: number | string, form: string) =>
    button(
      copied === `form-${id}` ? 'Copied' : 'Copy form details',
      () => panel.copy(`form-${id}`, form),
      { look: 'quiet', key: `form-${id}`, label: 'Copy form details, to send to Rolish' },
    );
  const back = list?.restore ?? null;

  /** Only they know it: the site is one whose words we do not know. */
  const didItGo = (it: Parameters<Panel['wentThrough']>[0]) =>
    notYet.includes(it.id)
      ? [
          button('I sent it', () => panel.wentThrough(it), {
            ...{ look: 'quiet', key: `yes-${it.id}` },
          }),
        ]
      : [
          button('Yes', () => panel.wentThrough(it), {
            ...{ look: 'main', key: `yes-${it.id}` },
            label: `Yes, it went through to ${it.company}`,
          }),
          button('Not yet', () => panel.notYet(it.id), { look: 'line', key: `no-${it.id}` }),
        ];

  return [
    isOn || run || !list
      ? null
      : h(
          'div',
          { class: 'title' },
          h('h1', {}, 'Choose sites in Rolish'),
          h('p', {}, 'Rolish applies to jobs you approved, in a tab you can see. No site is on.'),
          button('Choose sites', () => panel.go(SITES_PAGE), { look: 'main', key: 'choose' }),
        ),
    !list && listAt > 0
      ? notice(
          'warn',
          'info',
          h('p', {}, 'Rolish did not say which sites are on.'),
          button('Try again', panel.askRolish, { look: 'line', key: 'ask' }),
        )
      : null,
    pause && !run
      ? notice(
          'warn',
          'info',
          h(
            'p',
            {},
            pause === 'stop' ? 'Paused. Nothing starts by itself.' : 'Finish the open page first.',
          ),
          button('Go on', panel.goOnApplying, { look: 'line', key: 'go' }),
        )
      : null,
    run
      ? section(
          'Now',
          null,
          h(
            'div',
            { class: 'now' },
            company(run.task.company),
            h(
              'div',
              {},
              h('b', {}, run.task.title),
              h('p', {}, facts(run.task.company, placeOf(run.site).row)),
            ),
            h('p', { class: 'state', role: 'status' }, stepOf(run)),
          ),
        )
      : null,
    restored && !restore && !run
      ? notice(
          restored.reason ? 'warn' : 'good',
          restored.reason ? 'info' : 'check',
          h('p', {}, restored.reason ? NOT_PUT[restored.reason] : PUT[restored.purpose]),
          restored.form ? copyForm('profile', restored.form) : null,
        )
      : null,
    // The job's resume is still there, and only they can put it right.
    back?.state === 'failed' && !restore
      ? notice(
          'warn',
          'info',
          h('p', {}, 'Your usual resume is not back on Naukri yet.'),
          button('See it in Rolish', () => panel.go(SITES_PAGE), { look: 'line', key: 'back' }),
        )
      : null,
    back?.state === 'due' && back.purpose === 'usual' && pause === 'stop' && !restore
      ? h('p', {}, 'Your usual resume goes back on Naukri when you go on.')
      : null,
    needing.length > 0
      ? section(
          'Needs you',
          null,
          h(
            'ul',
            { class: 'rows' },
            ...needing.map((it) =>
              job(
                it,
                h(
                  'p',
                  { class: 'when' },
                  it.reason === 'by_hand' && !it.detail && notYet.includes(it.id)
                    ? 'Not sent yet. Apply there yourself.'
                    : said(it),
                ),
                it.reason === 'by_hand' ? h('div', { class: 'acts' }, ...didItGo(it)) : null,
                it.questions?.length ? questions(it.questions) : null,
                it.reason === 'question' ? answer(it.id) : null,
                it.form ? copyForm(it.id, it.form) : null,
                it.tabId === null
                  ? null
                  : button('Open the page', () => panel.showTab(it.tabId as number), {
                      look: 'quiet',
                      key: `tab-${it.id}`,
                    }),
              ),
            ),
          ),
        )
      : null,
    isOn
      ? section(
          waiting.length > 0 ? `Waiting: ${waiting.length}` : 'Waiting',
          button('Open Rolish', () => panel.go(READY_PAGE), { look: 'quiet', key: 'ready' }),
          waiting.length > 0
            ? h('ul', { class: 'rows' }, ...waiting.map((it) => job(it)))
            : h(
                'p',
                {},
                list
                  ? 'Nothing waits. Approve a job in Rolish and it starts here.'
                  : 'Jobs you approve in Rolish start here by themselves.',
              ),
        )
      : null,
    ended.length > 0
      ? section(
          'Earlier',
          null,
          h('ul', { class: 'rows' }, ...ended.map((it) => job(it, h('p', {}, said(it))))),
        )
      : null,
    isOn
      ? section(
          'Sites',
          pause === 'stop'
            ? null
            : button('Pause everything', panel.stopApplying, { look: 'quiet', key: 'pause' }),
          h('ul', { class: 'sites' }, ...lines.map((line) => siteRow(panel, line))),
          button('Change in Rolish', () => panel.go(SITES_PAGE), {
            ...{ look: 'quiet', key: 'choose' },
          }),
        )
      : null,
  ];
}
