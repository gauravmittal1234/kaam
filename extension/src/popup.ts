/** The popup: every screen the candidate sees. Plain DOM, no framework, no HTML from strings. */
import {
  checkGate,
  type CaptureMode,
  type GateInput,
  type GateReason,
  type MicPermission,
} from './consent';
import { NOTICE_TEXT, PAGES, type Interview } from './contract';
import type {
  EmployerAnswer,
  InterviewsAnswer,
  PopupMessage,
  Result,
  StartInput,
  View,
} from './messages';
import { elapsedMs, formatClock, platformOf } from './popup-logic';

type Child = Node | string | null | false | undefined;
type Screen = (HTMLElement | false | null)[];
type Props = Record<string, string | boolean | ((event: Event) => void) | undefined>;

function h<K extends keyof HTMLElementTagNameMap>(
  tag: K,
  props: Props = {},
  ...children: Child[]
): HTMLElementTagNameMap[K] {
  const el = document.createElement(tag);
  for (const [key, value] of Object.entries(props)) {
    if (value === undefined || value === false) continue;
    if (typeof value === 'function')
      el.addEventListener(key.replace(/^on/, '').toLowerCase(), value);
    else if (value === true) el.setAttribute(key, '');
    else if (key === 'class') el.className = value;
    else el.setAttribute(key, value);
  }
  for (const child of children) if (child) el.append(child);
  return el;
}

const app = document.getElementById('app') as HTMLElement;
const account = document.getElementById('account') as HTMLElement;

let view: View | null = null;
let busy = false;
let problem: string | null = null;
let confirmDelete = false;
let tab: { id: number; url: string | undefined } | null = null;
let mic: MicPermission = 'prompt';
let interviews: Interview[] | null | 'failed' = null;
let employer: EmployerAnswer | null = null;
let copied = false;
let pairingCode = '';
const EMPTY_FORM = {
  interviewId: '' as string,
  mode: 'everyone' as CaptureMode,
  toldParticipants: false,
  wearsHeadphones: false,
  employerOverride: false,
  noticeCopied: false,
};
const form = { ...EMPTY_FORM };

/** Nothing ticked: what was said about one call is never carried over to another. */
function clearForm(): void {
  Object.assign(form, EMPTY_FORM);
  copied = false;
  interviews = null;
  employer = null;
}

function current(): View | null {
  return view;
}

function send<T>(message: PopupMessage): Promise<T> {
  return chrome.runtime.sendMessage(message) as Promise<T>;
}

async function act(message: PopupMessage): Promise<void> {
  if (busy) return;
  busy = true;
  problem = null;
  render();
  try {
    const result = await send<Result>(message);
    view = result.view;
    if (!result.ok) problem = result.error.message;
    // The rule was not known a moment ago: ask again, so that its notice and its box appear.
    if (!result.ok && result.error.code === 'employer_forbids') void loadEmployer();
  } catch {
    problem = 'Something went wrong. Close this window and open it again.';
  }
  busy = false;
  render();
}

async function findTab(): Promise<void> {
  // The browser smoke test opens this page in a tab and names the call tab itself.
  const named = Number(new URLSearchParams(location.search).get('tab'));
  try {
    if (named > 0) {
      const t = await chrome.tabs.get(named);
      tab = { id: named, url: t.url };
      return;
    }
    const [active] = await chrome.tabs.query({ active: true, lastFocusedWindow: true });
    tab = active?.id !== undefined ? { id: active.id, url: active.url } : null;
  } catch {
    tab = null;
  }
}

/** Looks again at which tab is in front, so that the tab ticked on is the tab recorded. */
async function start(input: Omit<StartInput, 'tabId' | 'platform'>): Promise<void> {
  await findTab();
  if (!tab) {
    clearForm();
    return refresh(true);
  }
  await act({
    type: 'popup/start',
    input: { ...input, tabId: tab.id, platform: platformOf(tab.url) },
  });
  if (current()?.session.phase !== 'consent') clearForm();
}

/** Another tab came to the front while this window stayed open. */
async function syncTab(): Promise<void> {
  const before = tab?.id;
  await findTab();
  if (tab?.id === before) return;
  clearForm();
  await refresh(true);
}

async function checkMic(): Promise<void> {
  try {
    const status = await navigator.permissions.query({ name: 'microphone' as PermissionName });
    mic = status.state;
    status.onchange = () => {
      mic = status.state;
      render();
    };
  } catch {
    mic = 'prompt';
  }
}

async function loadInterviews(): Promise<void> {
  interviews = null;
  const answer = await send<InterviewsAnswer>({ type: 'popup/interviews' }).catch(
    () => ({ ok: false }) as InterviewsAnswer,
  );
  interviews = answer.ok ? answer.interviews : 'failed';
  render();
}

async function loadEmployer(): Promise<void> {
  form.employerOverride = false;
  if (!form.interviewId) {
    employer = { policy: 'not_checked', companyName: null };
    render();
    return;
  }
  employer = null;
  render();
  const asked = form.interviewId;
  const answer = await send<EmployerAnswer>({
    type: 'popup/employerCheck',
    interviewId: asked,
  }).catch(() => ({ policy: 'not_checked', companyName: null }) as EmployerAnswer);
  if (asked !== form.interviewId) return;
  employer = answer;
  render();
}

function gateInput(): GateInput {
  return {
    mode: form.mode,
    toldParticipants: form.toldParticipants,
    wearsHeadphones: form.wearsHeadphones,
    // While the answer is on its way the gate stays closed by the "checking" state below.
    employerPolicy: employer?.policy ?? 'not_checked',
    employerOverride: form.employerOverride,
    micPermission: mic,
  };
}

const GATE_HINTS: Record<GateReason, string> = {
  tell_participants: 'To start, tick "I have told the other participants".',
  headphones_or_tell:
    'To start, tick that you are wearing headphones, or that you have told the others.',
  employer_override: 'To start, tick the box in the red notice above.',
  microphone: 'To start, allow the microphone first.',
};

/* ---------- screens ---------- */

function alertBox(): HTMLElement | null {
  const text = problem ?? view?.session.problem ?? null;
  return text ? h('p', { class: 'alert', role: 'alert' }, text) : null;
}

/** Deleted here is not deleted at Rolish until Rolish has said so. */
function undeleted(v: View): HTMLElement | null {
  if (v.undeleted === 0) return null;
  return h(
    'div',
    { class: 'warn', id: 'undeleted', role: 'group', 'aria-label': 'Not yet deleted' },
    h(
      'p',
      {},
      h(
        'strong',
        {},
        v.undeleted === 1
          ? 'One recording is not yet deleted at Rolish.'
          : `${v.undeleted} recordings are not yet deleted at Rolish.`,
      ),
    ),
    h(
      'p',
      {},
      'It is gone from this computer. Delete it at Rolish too, or connect the same account here again and it is done for you.',
    ),
    h(
      'div',
      { class: 'row' },
      h(
        'button',
        {
          type: 'button',
          class: 'btn secondary small',
          onclick: () => void chrome.tabs.create({ url: v.origin + PAGES.notes }),
        },
        'Delete it at Rolish',
      ),
      h(
        'button',
        {
          type: 'button',
          class: 'btn ghost small',
          disabled: busy,
          onclick: () => void act({ type: 'popup/forgetDeletes' }),
        },
        'I have deleted it there',
      ),
    ),
  );
}

const SOUND_GOES = 'The sound is sent to Rolish and written down by Google’s AI, then deleted.';

function unpaired(v: View): Screen {
  return [
    h('h1', {}, 'Connect to Rolish'),
    undeleted(v),
    h(
      'p',
      {},
      'Get a code from your Rolish account and type it here. This window never asks for your password.',
    ),
    h(
      'button',
      {
        type: 'button',
        class: 'btn secondary',
        onclick: () => void chrome.tabs.create({ url: v.origin + PAGES.connect }),
      },
      'Open Rolish to get a code',
    ),
    h(
      'form',
      {
        class: 'stack',
        onsubmit: (event) => {
          event.preventDefault();
          void act({ type: 'popup/pair', code: pairingCode });
        },
      },
      h('label', { for: 'code' }, 'Code from Rolish'),
      h('input', {
        id: 'code',
        name: 'code',
        type: 'text',
        class: 'code',
        autocomplete: 'off',
        autocapitalize: 'characters',
        spellcheck: 'false',
        maxlength: '12',
        required: true,
        value: pairingCode,
        placeholder: '8 letters and numbers',
        oninput: (event) => {
          pairingCode = (event.target as HTMLInputElement).value;
        },
      }),
      alertBox(),
      h(
        'button',
        { type: 'submit', class: 'btn primary', disabled: busy },
        busy ? 'Connecting…' : 'Connect',
      ),
    ),
  ];
}

function footer(v: View, canDisconnect: boolean): HTMLElement {
  return h(
    'footer',
    { class: 'foot' },
    h('span', {}, `Connected as ${v.accountLabel ?? 'you'}`),
    canDisconnect &&
      h(
        'button',
        { type: 'button', class: 'link', onclick: () => void act({ type: 'popup/disconnect' }) },
        'Disconnect',
      ),
  );
}

function idle(v: View): Screen {
  const platform = platformOf(tab?.url);
  return [
    h('h1', {}, 'Ready when you are'),
    undeleted(v),
    h(
      'p',
      {},
      'Open this window on the tab where your call is running, then start. Nothing is recorded until you do.',
    ),
    platform === 'other' &&
      h(
        'p',
        { class: 'note' },
        'This tab does not look like a Google Meet, Zoom or Teams call. You can still start.',
      ),
    alertBox(),
    h(
      'button',
      {
        type: 'button',
        class: 'btn primary',
        id: 'begin',
        disabled: busy || !tab,
        onclick: () => {
          if (!tab) return;
          clearForm();
          void act({ type: 'popup/openConsent', tabId: tab.id }).then(() => {
            if (current()?.session.phase === 'consent') {
              void loadInterviews();
              void loadEmployer();
            }
          });
        },
      },
      'Take notes on this call',
    ),
    h(
      'ul',
      { class: 'facts' },
      h('li', {}, 'Rolish never joins your call.'),
      h('li', {}, SOUND_GOES),
    ),
    footer(v, true),
  ];
}

function radio(value: CaptureMode, title: string, detail: string): HTMLElement {
  const id = `mode-${value}`;
  return h(
    'label',
    { class: 'choice', for: id },
    h('input', {
      type: 'radio',
      name: 'mode',
      id,
      value,
      checked: form.mode === value,
      onchange: () => {
        form.mode = value;
        render();
      },
    }),
    h('span', {}, h('strong', {}, title), h('span', { class: 'detail' }, detail)),
  );
}

function check(
  id: string,
  label: string,
  checked: boolean,
  onChange: (next: boolean) => void,
): HTMLElement {
  return h(
    'label',
    { class: 'choice', for: id },
    h('input', {
      type: 'checkbox',
      id,
      checked,
      onchange: (event) => {
        onChange((event.target as HTMLInputElement).checked);
        render();
      },
    }),
    h('span', {}, label),
  );
}

function employerNotice(): HTMLElement | null {
  if (employer === null)
    return h('p', { class: 'note', id: 'employer' }, 'Checking this employer’s rules…');
  if (employer.policy === 'forbids') {
    return h(
      'div',
      { class: 'warn', id: 'employer', role: 'group', 'aria-label': 'Employer rule' },
      h(
        'p',
        {},
        h(
          'strong',
          {},
          `${employer.companyName ?? 'This employer'} does not allow candidates to use notetakers in interviews.`,
        ),
      ),
      h('p', {}, 'Using one could cost you the offer. Think about taking notes by hand instead.'),
      check(
        'override',
        'I understand, and I want to start anyway',
        form.employerOverride,
        (next) => {
          form.employerOverride = next;
        },
      ),
    );
  }
  if (employer.policy === 'not_checked') {
    return h(
      'p',
      { class: 'note', id: 'employer' },
      'We could not check whether this employer allows notetakers. Some do not. If you are unsure, ask your recruiter.',
    );
  }
  return h(
    'p',
    { class: 'note', id: 'employer' },
    `We do not know of a rule against notetakers at ${employer.companyName ?? 'this employer'}. That is not a promise; ask if unsure.`,
  );
}

/** The line for the meeting chat, a way to copy it, and the tick that it was said. */
function toldParts(): HTMLElement[] {
  return [
    h('blockquote', { id: 'notice-text' }, NOTICE_TEXT),
    h(
      'button',
      {
        type: 'button',
        class: 'btn secondary small',
        id: 'copy',
        onclick: () => {
          void navigator.clipboard.writeText(NOTICE_TEXT).then(
            () => {
              form.noticeCopied = true;
              copied = true;
              render();
            },
            () => {
              problem = 'Could not copy. Select the line and copy it yourself.';
              render();
            },
          );
        },
      },
      copied ? 'Copied' : 'Copy this line',
    ),
    h('span', { class: 'sr', role: 'status' }, copied ? 'Copied to the clipboard.' : ''),
    check('told', 'I have told the other participants', form.toldParticipants, (next) => {
      form.toldParticipants = next;
    }),
  ];
}

function tellOthers(): HTMLElement {
  return h(
    'div',
    { class: 'notice' },
    h('h2', { id: 'tell' }, 'Tell the others first'),
    h('p', {}, 'Paste this in the meeting chat. Rolish never posts for you.'),
    ...toldParts(),
  );
}

/** "My voice only" holds only if the microphone cannot hear the others. */
function keepOthersOut(): HTMLElement {
  return h(
    'div',
    { class: 'notice' },
    h('h2', { id: 'tell' }, 'Headphones, or tell the others'),
    h(
      'p',
      {},
      'On loudspeakers your microphone hears the others too, and their words would be written down. One of these must be true:',
    ),
    check(
      'headphones',
      'I am wearing headphones, and will keep them on',
      form.wearsHeadphones,
      (next) => {
        form.wearsHeadphones = next;
      },
    ),
    h('p', {}, 'Or paste this in the meeting chat. Rolish never posts for you.'),
    ...toldParts(),
  );
}

function consent(): Screen {
  const gate =
    employer === null ? ({ allowed: false, reason: null } as const) : checkGate(gateInput());
  const hint = gate.allowed
    ? null
    : gate.reason
      ? GATE_HINTS[gate.reason]
      : 'Checking this employer’s rules…';
  const list = Array.isArray(interviews) ? interviews : [];

  return [
    h('h1', {}, 'Before you start'),
    h(
      'form',
      {
        class: 'stack',
        onsubmit: (event) => {
          event.preventDefault();
          if (!gate.allowed) return;
          const chosen = list.find((i) => i.id === form.interviewId);
          const input: Omit<StartInput, 'tabId' | 'platform'> = {
            mode: form.mode,
            toldParticipants: form.toldParticipants,
            wearsHeadphones: form.wearsHeadphones,
            employerOverride: form.employerOverride,
            noticeCopied: form.noticeCopied,
            interviewId: chosen?.id ?? null,
            interviewLabel: chosen ? `${chosen.companyName}, ${chosen.roleTitle}` : null,
            micPermission: mic,
          };
          void start(input);
        },
      },
      h(
        'div',
        { class: 'field' },
        h('label', { for: 'interview' }, 'Which interview is this?'),
        h(
          'select',
          {
            id: 'interview',
            disabled: interviews === null,
            onchange: (event) => {
              form.interviewId = (event.target as HTMLSelectElement).value;
              void loadEmployer();
            },
          },
          h('option', { value: '', selected: form.interviewId === '' }, 'Not linked to a pitch'),
          ...list.map((i) =>
            h(
              'option',
              { value: i.id, selected: form.interviewId === i.id },
              `${i.companyName}, ${i.roleTitle}`,
            ),
          ),
        ),
        interviews === null && h('p', { class: 'note' }, 'Loading your interviews…'),
        interviews === 'failed' &&
          h(
            'p',
            { class: 'note' },
            'Your interviews could not be loaded. You can still start without linking.',
          ),
        Array.isArray(interviews) &&
          interviews.length === 0 &&
          h(
            'p',
            { class: 'note' },
            'You have no tracked pitches yet. You can still start without linking.',
          ),
      ),
      employerNotice(),
      h(
        'fieldset',
        {},
        h('legend', {}, 'What to record'),
        radio('everyone', 'Everyone on the call', 'Their voices and yours.'),
        radio(
          'mic_only',
          'My voice only',
          'Only your microphone. Without headphones it can also pick up the others.',
        ),
      ),
      form.mode === 'everyone' ? tellOthers() : keepOthersOut(),
      mic !== 'granted' &&
        h(
          'div',
          { class: 'notice' },
          h('h2', {}, 'Allow the microphone'),
          h('p', {}, 'Chrome asks once, in a new tab. Come back here after you allow it.'),
          h(
            'button',
            {
              type: 'button',
              class: 'btn secondary small',
              id: 'allow-mic',
              onclick: () =>
                void chrome.tabs.create({ url: chrome.runtime.getURL('permission.html') }),
            },
            'Allow the microphone',
          ),
        ),
      form.mode === 'everyone' &&
        h(
          'p',
          { class: 'note' },
          'Headphones work best: they stop the others’ voices being picked up twice.',
        ),
      h(
        'p',
        { class: 'note', id: 'where' },
        `${SOUND_GOES} The words stay in your Rolish account until you delete them.`,
      ),
      alertBox(),
      h('p', { class: 'hint', id: 'gate-hint', role: 'status' }, hint ?? ''),
      h(
        'div',
        { class: 'row' },
        h(
          'button',
          {
            type: 'submit',
            class: 'btn primary',
            id: 'start',
            disabled: busy || !gate.allowed,
            'aria-describedby': 'gate-hint',
          },
          busy ? 'Starting…' : 'Start notes',
        ),
        h(
          'button',
          {
            type: 'button',
            class: 'btn ghost',
            disabled: busy,
            onclick: () => void act({ type: 'popup/cancelConsent' }),
          },
          'Cancel',
        ),
      ),
    ),
  ];
}

function deleteControl(): HTMLElement {
  if (!confirmDelete) {
    return h(
      'button',
      {
        type: 'button',
        class: 'link danger',
        id: 'delete',
        onclick: () => {
          confirmDelete = true;
          render();
        },
      },
      'Delete this recording',
    );
  }
  return h(
    'div',
    { class: 'warn', role: 'group', 'aria-label': 'Delete this recording' },
    h('p', {}, 'Delete everything recorded in this interview? This cannot be undone.'),
    h(
      'div',
      { class: 'row' },
      h(
        'button',
        {
          type: 'button',
          class: 'btn danger',
          id: 'delete-yes',
          disabled: busy,
          onclick: () => {
            confirmDelete = false;
            void act({ type: 'popup/abort' });
          },
        },
        'Delete',
      ),
      h(
        'button',
        {
          type: 'button',
          class: 'btn ghost',
          onclick: () => {
            confirmDelete = false;
            render();
          },
        },
        'Keep',
      ),
    ),
  );
}

function live(v: View): Screen {
  const s = v.session;
  const paused = s.phase === 'paused';
  return [
    h(
      'div',
      { class: `status ${paused ? 'paused' : 'recording'}` },
      h('span', { class: 'dot', 'aria-hidden': 'true' }),
      h('h1', { id: 'phase' }, paused ? 'Paused' : 'Taking notes'),
      h(
        'span',
        { class: 'clock', id: 'clock', 'aria-label': 'Time recorded' },
        formatClock(elapsedMs(s, Date.now())),
      ),
    ),
    h(
      'p',
      {},
      s.mode === 'mic_only' ? 'Your microphone only.' : 'Everyone on the call.',
      s.interviewLabel ? ` ${s.interviewLabel}.` : '',
    ),
    alertBox(),
    h(
      'div',
      { class: 'row' },
      paused
        ? h(
            'button',
            {
              type: 'button',
              class: 'btn secondary',
              id: 'resume',
              disabled: busy,
              onclick: () => void act({ type: 'popup/resume' }),
            },
            'Resume',
          )
        : h(
            'button',
            {
              type: 'button',
              class: 'btn secondary',
              id: 'pause',
              disabled: busy,
              onclick: () => void act({ type: 'popup/pause' }),
            },
            'Pause',
          ),
      h(
        'button',
        {
          type: 'button',
          class: 'btn primary',
          id: 'stop',
          disabled: busy,
          onclick: () => void act({ type: 'popup/stop' }),
        },
        'Stop',
      ),
    ),
    h(
      'p',
      { class: 'note', id: 'sent' },
      `Sent to Rolish so far: ${s.upload.confirmed} ${s.upload.confirmed === 1 ? 'piece' : 'pieces'}.`,
    ),
    deleteControl(),
    footer(v, false),
  ];
}

function stopping(v: View): Screen {
  const s = v.session;
  return [
    h('h1', { id: 'phase' }, 'Sending the last pieces'),
    s.upload.blocked
      ? h(
          'p',
          { class: 'alert', role: 'alert' },
          'This browser is no longer connected to Rolish. Connect again to send the rest, or delete it.',
        )
      : h(
          'p',
          { role: 'status' },
          s.upload.pending > 0
            ? `${s.upload.pending} still to send. You can close this window.`
            : 'Almost done. You can close this window.',
        ),
    alertBox(),
    h(
      'p',
      { class: 'note' },
      'Anything that cannot be sent within a day is deleted from this computer.',
    ),
    deleteControl(),
    footer(v, false),
  ];
}

function uploaded(v: View): Screen {
  return [
    h('h1', { id: 'phase' }, 'Done'),
    h(
      'p',
      {},
      'Your notes will appear in Rolish in a few minutes. Nothing is left on this computer, and the sound is deleted once it has been written up.',
    ),
    v.session.incomplete &&
      h('p', { class: 'note' }, 'Some of the sound did not arrive, so the notes may have gaps.'),
    h(
      'div',
      { class: 'row' },
      h(
        'button',
        {
          type: 'button',
          class: 'btn primary',
          onclick: () => void chrome.tabs.create({ url: v.origin + PAGES.notes }),
        },
        'Open my notes in Rolish',
      ),
      h(
        'button',
        {
          type: 'button',
          class: 'btn ghost',
          id: 'again',
          onclick: () => void act({ type: 'popup/reset' }),
        },
        'Close',
      ),
    ),
    footer(v, true),
  ];
}

function render(): void {
  const focused = document.activeElement?.id;
  let nodes: Screen;
  if (!view) nodes = [h('p', { role: 'status' }, 'Loading…')];
  else if (!view.paired && view.session.sessionId === null) nodes = unpaired(view);
  else if (!view.paired) nodes = [...stopping(view), ...unpaired(view).slice(1)];
  else {
    switch (view.session.phase) {
      case 'idle':
        nodes = idle(view);
        break;
      case 'consent':
        nodes = consent();
        break;
      case 'recording':
      case 'paused':
        nodes = live(view);
        break;
      case 'stopping':
        nodes = stopping(view);
        break;
      case 'uploaded':
        nodes = uploaded(view);
        break;
    }
  }
  app.replaceChildren(...nodes.filter((n): n is HTMLElement => Boolean(n)));
  app.dataset.phase = view ? (view.paired ? view.session.phase : 'unpaired') : 'loading';
  account.textContent = view?.accountLabel ?? '';
  if (focused) document.getElementById(focused)?.focus();
}

async function refresh(first = false): Promise<void> {
  try {
    view = await send<View>(
      first ? { type: 'popup/open', tabId: tab?.id ?? null } : { type: 'popup/view' },
    );
  } catch {
    problem = 'The notetaker could not start. Close this window and open it again.';
  }
  render();
}

chrome.runtime.onMessage.addListener((message: { type?: string }) => {
  if (message?.type === 'state/changed' && !busy) void refresh();
  return false;
});

chrome.tabs.onActivated.addListener(() => void syncTab());
chrome.windows.onFocusChanged.addListener(() => void syncTab());

setInterval(() => {
  const clock = document.getElementById('clock');
  if (clock && view) clock.textContent = formatClock(elapsedMs(view.session, Date.now()));
}, 1000);

void (async () => {
  render();
  await Promise.all([findTab(), checkMic()]);
  await refresh(true);
  const now = current();
  if (now?.paired && now.session.phase === 'consent') {
    void loadInterviews();
    void loadEmployer();
  }
})();
