import { READS_LINKEDIN } from './switches';
import { h } from '../src/dom';
import { CONNECT_PAGE, LIMITS } from './contract';
import { icon, mark } from './draw';
import { button, type Child } from './parts';
import type { Panel } from './state';

/** Connecting this browser, and what to do when there is nothing to show of the page. */

export const cleanCode = (text: string): string =>
  text
    .toUpperCase()
    .replace(/[^A-Z0-9]/g, '')
    .slice(0, LIMITS.pairingCodeLength);

export function connectScreen(panel: Panel): Child[] {
  const isBusy = panel.state.busy === 'pair';
  const input = h('input', {
    id: 'f-code',
    name: 'code',
    type: 'text',
    inputmode: 'text',
    autocomplete: 'off',
    autocapitalize: 'characters',
    spellcheck: 'false',
    placeholder: '········',
    disabled: isBusy,
    'aria-describedby': 'h-code',
    oninput: (event: Event) => {
      const box = event.target as HTMLInputElement;
      const code = cleanCode(box.value);
      if (box.value !== code) box.value = code;
      panel.state.code = code;
      // The eighth letter is the last thing to do: nothing is left to press.
      if (code.length === LIMITS.pairingCodeLength) panel.pair(code);
    },
  });
  input.value = panel.state.code;
  return [
    h(
      'div',
      { class: 'welcome' },
      mark(),
      h('h1', {}, 'Save any job, from any site'),
      h('p', {}, 'Connect this browser to your Rolish account once. It takes a minute.'),
    ),
    h(
      'ol',
      { class: 'steps' },
      h(
        'li',
        {},
        h('b', {}, 'Get a code'),
        h('p', {}, 'Rolish shows it to you, signed in as yourself.'),
        button('Get a code', () => panel.go(CONNECT_PAGE), {
          look: 'main',
          icon: 'external',
          key: 'main',
        }),
      ),
      h(
        'li',
        {},
        h('label', { for: 'f-code' }, 'Paste it here'),
        input,
        h(
          'p',
          { class: 'hint', id: 'h-code' },
          isBusy ? 'Connecting…' : '8 letters and numbers. It works for ten minutes.',
        ),
      ),
    ),
    h(
      'p',
      { class: 'promise' },
      icon('lock'),
      'It reads a page only when you press for it. It applies only to jobs you approved, on sites you switch on.',
    ),
  ];
}

const way = (name: string, title: string, text: string) =>
  h('li', {}, icon(name), h('span', {}, h('b', {}, title), h('small', {}, text)));

/** Nothing has been read yet. */
export const idleScreen = (): Child[] => [
  h(
    'div',
    { class: 'title' },
    h('h1', {}, 'Open a page, then press the Rolish icon'),
    h('p', {}, 'The icon is beside the address bar. Alt + Shift + S does the same.'),
  ),
  h(
    'ul',
    { class: 'known' },
    way(
      'briefcase',
      'A job',
      `On Naukri, IIMJobs, ${READS_LINKEDIN ? 'LinkedIn, ' : ''}Indeed or a company’s own page`,
    ),
    READS_LINKEDIN
      ? way('chat', 'A hiring post', 'Open it on LinkedIn, or select its words on your feed')
      : null,
    READS_LINKEDIN ? way('user', 'A person', 'Their LinkedIn profile, to add them to a job') : null,
  ),
];

const SAID = {
  list: [
    'This is a list of jobs',
    'Open one of them, then press the Rolish icon. One job is read at a time.',
  ],
  off: [
    'Rolish does not read LinkedIn',
    'Copy what you need from the page and type the job in. Every other job site works with one press.',
  ],
  ask: [
    'Let Rolish read job sites',
    `You have moved to another site. Allow job sites once, and “Read this one” works on Naukri, IIMJobs, ${READS_LINKEDIN ? 'LinkedIn' : 'Indeed'} and others. A page is still read only when you press.`,
  ],
  blocked: [
    'Press the Rolish icon to read this page',
    'Chrome lets Rolish read a page only after you press the icon on it. Some pages, like Chrome’s own, cannot be read at all.',
  ],
  unknown: [
    'No job found on this page',
    'If there is one, select its words with the mouse and press the Rolish icon again. For a post on your feed, do the same.',
  ],
} as const;

export function nothingScreen(panel: Panel, why: Exclude<keyof typeof SAID, 'ask'>): Child[] {
  const isAsking = why === 'blocked' && !panel.state.hasSites;
  const [title, text] = SAID[isAsking ? 'ask' : why];
  return [
    h('div', { class: 'title' }, h('h1', {}, title), h('p', {}, text)),
    isAsking
      ? button('Allow job sites', panel.allowSites, { look: 'main', key: 'allow-sites' })
      : null,
    isAsking
      ? h('p', { class: 'hint' }, 'Any other site: press the Rolish icon beside the address bar.')
      : null,
    why === 'list'
      ? null
      : button('Type the job in yourself', panel.byHand, { icon: 'edit', key: 'by-hand' }),
  ];
}
