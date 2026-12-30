import { h } from '../src/dom';
import type { Need, RunnerSite } from './apply/contract';
import type { Question } from './apply/match';
import type { Detail } from './apply/messages';
import { APPLY_SITES, SITE_KEYS } from './apply/sites';
import type { Past, Run } from './apply/state';
import { button, company, facts, notice, section, type Child } from './parts';
import type { Panel } from './state';

/** Where approved applications are kept, and where a form's questions are answered. */
const READY_PAGE = '/ready';

function stepOf(run: Run): string {
  const site = APPLY_SITES[run.task.site].name;
  if (run.waits === 'code') return 'The page asks for a code. Type it there';
  if (run.waits) return 'The page asks for a check. Do it there';
  if (run.step === 'opening') return `Opening ${site}`;
  if (run.step === 'filling') return 'Filling in the form';
  if (run.step === 'asking') return 'About to send';
  if (run.step === 'pressed') return `Sent. Waiting for ${site} to confirm`;
  return 'Telling Rolish how it went';
}

/** Stop is in sight on every tab while something runs. */
export function applyStrip(panel: Panel): Node | null {
  const { run } = panel.state.apply;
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
  other_site: 'This job is applied for on another site. Open it and apply there.',
  code: 'The page asks for a code. Type it there, then go on.',
  slow: 'The page took too long. Look at it, then try again in Rolish.',
  no_resume: 'Your resume could not be attached. Nothing was sent.',
  cut: 'It was cut off before sending. Nothing was sent.',
  not_told: 'Rolish could not be reached, so nothing was sent.',
  closed: 'The tab was closed.',
};
const NEEDED: Record<Need, string> = {
  sign_in: 'Sign in there, then go on.',
  captcha: 'The page asks for a check that you are a person. Do it there.',
  question: 'The form asks something only you can answer.',
  changed_page: 'The page is not what Rolish knows. Apply there yourself.',
  blocked: 'The site said stop, so Rolish switched it off.',
};
function said(past: Pick<Past, 'state' | 'reason' | 'detail'>): string {
  const detail = past.detail && DETAILS[past.detail];
  if (past.state === 'applied') return 'Applied';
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
      h('p', {}, facts(it.company, APPLY_SITES[it.site].name)),
      ...more,
    ),
  );

function siteRow(panel: Panel, key: RunnerSite): Node {
  const { sites, asking } = panel.state.apply;
  const { name, rules } = APPLY_SITES[key];
  const isOn = sites[key] !== undefined;
  const isAsking = asking === key;
  return h(
    'li',
    {},
    h(
      'div',
      { class: 'site' },
      h('b', { id: `n-${key}` }, name),
      h('button', {
        type: 'button',
        role: 'switch',
        class: 'toggle',
        id: `b-site-${key}`,
        'aria-checked': String(isOn),
        'aria-labelledby': `n-${key}`,
        onclick: () => (isOn ? panel.forbidSite(key) : panel.askSite(isAsking ? null : key)),
      }),
    ),
    isAsking
      ? h(
          'div',
          { class: 'rules', id: `rules-${key}` },
          ...rules.map((rule) => h('p', {}, rule)),
          h(
            'div',
            {},
            button(`Turn on ${name}`, () => panel.allowSite(key), {
              look: 'main',
              key: `allow-${key}`,
            }),
            button('Not now', () => panel.askSite(null), { look: 'quiet', key: `no-${key}` }),
          ),
        )
      : null,
  );
}

export function applyScreen(panel: Panel): Child[] {
  const { run, past, pause, sites, list } = panel.state.apply;
  const isOn = Object.keys(sites).length > 0;
  // What ended here is newer than the list, and knows its tab.
  const here = past.filter(({ state }) => state === 'needs_you' || state === 'unconfirmed');
  const elsewhere = (list?.needsYou ?? []).filter(
    ({ id }) => id !== run?.task.id && !past.some((it) => it.id === id),
  );
  const waiting = (list?.waiting ?? []).filter(({ id }) => id !== run?.task.id);
  const ended = past.filter(({ state }) => state === 'applied' || state === 'stopped');
  const answer = (id: number) =>
    button('Answer in Rolish', () => panel.go(READY_PAGE), { look: 'quiet', key: `answer-${id}` });

  return [
    isOn || run
      ? null
      : h(
          'div',
          { class: 'title' },
          h('h1', {}, 'Rolish can apply for you'),
          h('p', {}, 'Only to jobs you approved, in a tab you can see. Choose the sites below.'),
        ),
    pause && !run
      ? notice(
          'warn',
          'info',
          h(
            'p',
            {},
            pause === 'stop' ? 'Stopped. Nothing starts by itself.' : 'Finish the open page first.',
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
              h('p', {}, facts(run.task.company, APPLY_SITES[run.task.site].name)),
            ),
            h('p', { class: 'state', role: 'status' }, stepOf(run)),
          ),
        )
      : null,
    here.length + elsewhere.length > 0
      ? section(
          'Needs you',
          null,
          h(
            'ul',
            { class: 'rows' },
            ...here.map((it) =>
              job(
                it,
                h('p', { class: 'when' }, said(it)),
                it.questions?.length ? questions(it.questions) : null,
                it.reason === 'question' ? answer(it.id) : null,
                it.tabId === null
                  ? null
                  : button('Open the page', () => panel.showTab(it.tabId as number), {
                      look: 'quiet',
                      key: `tab-${it.id}`,
                    }),
              ),
            ),
            ...elsewhere.map((it) =>
              job(
                it,
                h('p', { class: 'when' }, NEEDED[it.reason]),
                it.questions.length > 0 ? questions(it.questions) : null,
                answer(it.id),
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
    section(
      'Sites',
      null,
      h('ul', { class: 'sites' }, ...SITE_KEYS.map((key) => siteRow(panel, key))),
    ),
  ];
}
