import { h } from '../../src/dom';

/** The sign on the page while Rolish is at work in it, with Stop. The page can see it too. */
export type SignState =
  | 'filling'
  | 'sending'
  | 'checking'
  | 'answering'
  | 'question'
  | 'yours'
  | 'sent'
  | 'unsure'
  | 'stopped'
  | 'halted'
  | 'check'
  | 'apply'
  | 'next'
  | 'left'
  | 'help'
  | 'helped'
  | 'went'
  | 'unheard'
  | 'updating'
  | 'updated'
  | 'putting_back'
  | 'is_back'
  | 'not_updated'
  | 'other_resume';

const WORDS: Record<SignState, string> = {
  filling: 'Rolish is filling in this form',
  sending: 'Rolish is about to send it',
  checking: 'Sent. Waiting for the site to confirm',
  /** Behind the first press, where the site asks its questions one by one. */
  answering: 'Rolish is carrying on here',
  question: 'Rolish needs an answer from you',
  yours: 'Over to you: this page needs you',
  sent: 'Applied',
  unsure: 'Could not confirm. Please look',
  stopped: 'Stopped. Nothing was sent',
  halted: 'Stopped. Look if it was sent',
  check: 'Check it, then press send yourself',
  apply: 'Press Apply yourself, Rolish does the rest',
  next: 'Read this, then press the button yourself',
  left: 'Going to the company page',
  help: 'Press Apply, Rolish helps you fill in',
  helped: 'Check it, then send it yourself',
  went: 'Did it go through?',
  unheard: 'Rolish did not hear it. Again?',
  updating: 'Rolish is updating your resume here',
  updated: 'Your resume is updated',
  putting_back: 'Rolish is putting your usual resume back',
  is_back: 'Your usual resume is back',
  not_updated: 'Could not confirm the new resume. Please look',
  other_resume: 'This names another resume. Do not send it',
};
const CAN_STOP: readonly SignState[] = [
  'filling',
  'sending',
  'answering',
  'check',
  'apply',
  'next',
  'help',
  'helped',
  'updating',
  'putting_back',
];

const STYLE = `
:host { all: initial; position: fixed; z-index: 2147483647; top: 12px; left: 0; right: 0;
  width: max-content; max-width: calc(100vw - 24px); margin: 0 auto; }
div { display: flex; align-items: center; gap: 12px; min-height: 40px; padding: 0 8px 0 16px;
  border-radius: 10px; background: #12142b; color: #fff; font: 600 14px/20px Inter, system-ui, sans-serif;
  box-shadow: 0 8px 24px rgba(18, 20, 43, 0.24); white-space: nowrap; }
span { overflow: hidden; text-overflow: ellipsis; }
div:not(:has(button)) { padding-right: 16px; }
button { flex: none; min-height: 28px; padding: 0 12px; border: 0; border-radius: 6px; background: #ffb020;
  color: #12142b; font: inherit; cursor: pointer; }
button + button { margin-left: -4px; background: rgba(255, 255, 255, 0.16); color: #fff; }
button:focus-visible { outline: 2px solid #fff; outline-offset: 2px; }`;

let host: HTMLElement | null = null;
/** `words` instead of the usual ones, and buttons to answer with. */
export interface SignMore {
  words?: string;
  acts?: readonly (readonly [string, () => void])[];
}
export function showSign(state: SignState, stop: () => void, more: SignMore = {}): void {
  if (!host?.isConnected) {
    host = h('rolish-sign' as 'div');
    host.attachShadow({ mode: 'open' });
    document.documentElement.append(host);
  }
  host.shadowRoot?.replaceChildren(
    h('style', {}, STYLE),
    h(
      'div',
      { role: 'status' },
      h('span', {}, more.words ?? WORDS[state]),
      ...(more.acts ?? []).map(([name, act]) =>
        h('button', { type: 'button', onclick: act }, name),
      ),
      CAN_STOP.includes(state) ? h('button', { type: 'button', onclick: stop }, 'Stop') : null,
    ),
  );
}
