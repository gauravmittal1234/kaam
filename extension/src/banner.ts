/**
 * The on-page recording sign. Injected into the call tab only, and only when the candidate
 * starts notes there. It adds one element to the page and reads nothing from it.
 */
import type { BannerCommand, BannerMessage } from './messages';

const FLAG = '__rolishNotetakerBanner';
const scope = globalThis as unknown as Record<string, boolean | undefined>;

const CSS = `
:host { all: initial; position: fixed; top: 12px; left: 50%; transform: translateX(-50%); z-index: 2147483647; }
.bar { display: flex; align-items: center; gap: 10px; padding: 8px 10px 8px 14px; border-radius: 999px;
  background: #12142B; color: #fff; font: 600 13px/1.2 Inter, system-ui, sans-serif;
  box-shadow: 0 12px 32px -10px rgba(18, 20, 43, 0.5); border: 1px solid rgba(255, 255, 255, 0.16); }
.dot { width: 10px; height: 10px; border-radius: 50%; background: #FF5A4D; flex: none; }
.paused .dot { background: #FFB020; }
@media (prefers-reduced-motion: no-preference) { .recording .dot { animation: pulse 1.6s ease-in-out infinite; } }
@keyframes pulse { 50% { opacity: 0.35; } }
.label { white-space: nowrap; }
button { all: unset; cursor: pointer; padding: 6px 12px; border-radius: 999px; font: 600 12px/1.2 Inter, system-ui, sans-serif;
  background: rgba(255, 255, 255, 0.14); color: #fff; }
button:hover { background: rgba(255, 255, 255, 0.24); }
button:focus-visible { outline: 2px solid #FFB020; outline-offset: 2px; }
button.stop { background: #fff; color: #12142B; }
`;

if (!scope[FLAG]) {
  scope[FLAG] = true;

  let host: HTMLElement | null = null;
  let bar: HTMLElement | null = null;
  let label: HTMLElement | null = null;
  let toggle: HTMLButtonElement | null = null;
  let phase: 'recording' | 'paused' | null = null;
  let guard: MutationObserver | null = null;

  const send = (action: BannerMessage['action']) => {
    const message: BannerMessage = { type: 'banner/action', action };
    chrome.runtime.sendMessage(message).catch(() => undefined);
  };

  const build = () => {
    host = document.createElement('rolish-notetaker-sign');
    const root = host.attachShadow({ mode: 'closed' });
    // A constructed style sheet is not blocked by the page's own content security policy.
    const sheet = new CSSStyleSheet();
    sheet.replaceSync(CSS);
    root.adoptedStyleSheets = [sheet];

    bar = document.createElement('div');
    bar.setAttribute('role', 'status');
    const dot = document.createElement('span');
    dot.className = 'dot';
    label = document.createElement('span');
    label.className = 'label';
    toggle = document.createElement('button');
    toggle.type = 'button';
    toggle.addEventListener('click', () => send(phase === 'paused' ? 'resume' : 'pause'));
    const stop = document.createElement('button');
    stop.type = 'button';
    stop.className = 'stop';
    stop.textContent = 'Stop';
    stop.addEventListener('click', () => send('stop'));
    bar.append(dot, label, toggle, stop);
    root.append(bar);
  };

  const attach = () => {
    if (host && !host.isConnected) document.documentElement.append(host);
  };

  const show = (next: 'recording' | 'paused') => {
    phase = next;
    if (!host) build();
    if (bar) bar.className = `bar ${next}`;
    if (label)
      label.textContent = next === 'recording' ? 'Rolish is taking notes' : 'Rolish notes paused';
    if (toggle) toggle.textContent = next === 'recording' ? 'Pause' : 'Resume';
    attach();
    // The sign stays for as long as notes are being taken: if the page removes it, it goes back.
    guard ??= new MutationObserver(attach);
    guard.observe(document.documentElement, { childList: true });
  };

  const remove = () => {
    phase = null;
    guard?.disconnect();
    guard = null;
    host?.remove();
  };

  chrome.runtime.onMessage.addListener((message: BannerCommand, sender) => {
    if (sender.id !== chrome.runtime.id || sender.tab) return;
    if (message?.type === 'banner/state') show(message.phase);
    if (message?.type === 'banner/remove') remove();
  });
}
