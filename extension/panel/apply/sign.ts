import { h } from '../../src/dom';

/** The sign on the page while Rolish is at work in it, with Stop. The page can see it too. */
export type SignState =
  'filling' | 'sending' | 'checking' | 'question' | 'yours' | 'sent' | 'unsure' | 'stopped';

const WORDS: Record<SignState, string> = {
  filling: 'Rolish is filling in this form',
  sending: 'Rolish is about to send it',
  checking: 'Sent. Waiting for the site to confirm',
  question: 'Rolish needs an answer from you',
  yours: 'Over to you: this page needs you',
  sent: 'Applied',
  unsure: 'Could not confirm. Please look',
  stopped: 'Stopped. Nothing was sent',
};
const CAN_STOP: readonly SignState[] = ['filling', 'sending'];

const STYLE = `
:host { all: initial; position: fixed; z-index: 2147483647; top: 12px; left: 50%; transform: translateX(-50%); }
div { display: flex; align-items: center; gap: 12px; min-height: 40px; padding: 0 8px 0 16px;
  border-radius: 10px; background: #12142b; color: #fff; font: 600 14px/20px Inter, system-ui, sans-serif;
  box-shadow: 0 8px 24px rgba(18, 20, 43, 0.24); }
div:not(:has(button)) { padding-right: 16px; }
button { min-height: 28px; padding: 0 12px; border: 0; border-radius: 6px; background: #ffb020;
  color: #12142b; font: inherit; cursor: pointer; }
button:focus-visible { outline: 2px solid #fff; outline-offset: 2px; }`;

let host: HTMLElement | null = null;
export function showSign(state: SignState, stop: () => void): void {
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
      WORDS[state],
      CAN_STOP.includes(state) ? h('button', { type: 'button', onclick: stop }, 'Stop') : null,
    ),
  );
}
