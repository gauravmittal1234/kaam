/** The side panel's screens. Plain DOM, no framework, no HTML from strings. */
import { ROLISH_ORIGIN } from '../src/config';
import { h } from '../src/dom';
import { PanelApi, PanelApiError } from './api';
import {
  CONNECT_PAGE,
  PAIRING_CODE_PATTERN,
  type MessageRequest,
  type PersonResponse,
} from './contract';
import { shortName, visitKey, type Visit } from './visit';

interface Account {
  token: string;
  label: string;
}
type Kind = MessageRequest['kind'];

const ACCOUNT_KEY = 'account';
const app = document.getElementById('app') as HTMLElement;
const statusLine = document.getElementById('status') as HTMLElement;
const accountLine = document.getElementById('account') as HTMLElement;

let account: Account | null = null;
let visit: Visit | null = null;
let found: PersonResponse | null = null;
let isEditing = false;
let isBusy = false;
let problem: string | null = null;
let kind: Kind = 'advice';
let roleId: number | null = null;
let text = '';
/** The person changed the message: nothing may replace it unless they ask. */
let isOwnText = false;
let isCopied = false;
/** What is typed in a form, so that drawing the screen again never loses it. */
let draft = new Map<string, string>();
/** Goes up with every request and every click on the toolbar: only the latest may answer. */
let turn = 0;

const api = new PanelApi(ROLISH_ORIGIN, async () => account?.token ?? null);

const open = (path: string) => void chrome.tabs.create({ url: `${ROLISH_ORIGIN}${path}` });

/** Run one request. It replaces the one before; `isCurrent` says whether it still counts. */
async function run(work: (isCurrent: () => boolean) => Promise<void>): Promise<void> {
  turn += 1;
  const mine = turn;
  const token = account?.token;
  isBusy = true;
  problem = null;
  render();
  try {
    await work(() => mine === turn);
  } catch (error) {
    if (token && error instanceof PanelApiError && error.code === 'unauthorised') {
      await forget(token);
    }
    if (mine === turn) {
      problem = error instanceof PanelApiError ? error.message : 'Something went wrong. Try again.';
    }
  }
  if (mine !== turn) return;
  isBusy = false;
  render();
}

/** Drop a token that no longer works, and only that one: another window may hold a new one. */
async function forget(token: string): Promise<void> {
  const kept = await chrome.storage.local.get(ACCOUNT_KEY);
  if ((kept[ACCOUNT_KEY] as Account | undefined)?.token === token) {
    await chrome.storage.local.remove(ACCOUNT_KEY);
  }
  if (account?.token !== token) return;
  account = null;
  clear();
}

function clear(): void {
  found = null;
  text = '';
  isOwnText = false;
  isCopied = false;
  isEditing = false;
  draft = new Map();
}

function show(answer: PersonResponse): void {
  clear();
  found = answer;
  isEditing = !answer.person?.companyName;
  roleId = answer.jobs[0]?.roleId ?? null;
}

async function lookUp(): Promise<void> {
  turn += 1;
  clear();
  isBusy = false;
  problem = null;
  const profileUrl = visit?.profileUrl;
  if (!account || !profileUrl) return render();
  await run(async (isCurrent) => {
    const answer = await api.person(profileUrl);
    if (!isCurrent()) return;
    show(answer);
    await write(isCurrent);
  });
}

/** Ask Rolish for the words, for the job and the kind of message that are chosen. */
async function write(isCurrent: () => boolean): Promise<void> {
  const person = found?.person;
  if (!person || isEditing) return;
  // Words for another job must not stay under this one, also when the answer never comes.
  text = '';
  isOwnText = false;
  isCopied = false;
  const words = await api.message({ personId: person.id, kind, roleId });
  if (isCurrent()) text = words;
}

function field(
  label: string,
  name: string,
  value: string,
  options: { isOptional?: boolean; list?: string; max: number },
) {
  return h(
    'div',
    { class: 'field' },
    h(
      'label',
      { for: name },
      label,
      options.isOptional && h('span', { class: 'optional' }, ' (optional)'),
    ),
    h('input', {
      type: 'text',
      id: name,
      name,
      value: draft.get(name) ?? value,
      oninput: remember,
      maxlength: String(options.max),
      autocomplete: 'off',
      required: !options.isOptional,
      list: options.list,
    }),
  );
}

function remember(event: Event): void {
  const { id, value } = event.target as HTMLInputElement;
  draft.set(id, value);
}

/** While a request runs, buttons do nothing but keep the keyboard's place. */
const button = (id: string, label: string, look: string, onclick?: () => void, isOff = isBusy) =>
  h(
    'button',
    {
      type: onclick ? 'button' : 'submit',
      id,
      class: `btn ${look}`,
      'aria-disabled': isOff ? 'true' : undefined,
      onclick: onclick && (() => void (isOff || onclick())),
    },
    label,
  );
const link = (id: string, label: string, onclick: () => void) =>
  h('button', { type: 'button', id, class: 'link', onclick }, label);

function form(onsubmit: (values: FormData) => void, ...children: (Node | false | null)[]) {
  return h(
    'form',
    {
      class: 'stack',
      onsubmit: (event: Event) => {
        event.preventDefault();
        if (!isBusy) onsubmit(new FormData(event.target as HTMLFormElement));
      },
    },
    ...children,
  );
}

const browserName = () => {
  const { platform, brands = [] } = (
    navigator as Navigator & { userAgentData?: { platform: string; brands: { brand: string }[] } }
  ).userAgentData ?? { platform: '' };
  const isEdge = brands.some(({ brand }) => brand === 'Microsoft Edge');
  return `${isEdge ? 'Edge' : 'Chrome'}${platform ? ` on ${platform}` : ''}`.slice(0, 60);
};

function connectScreen() {
  return [
    h('h1', {}, 'Connect to Rolish'),
    h('p', {}, 'Rolish shows you a code on its own page. Type it here once.'),
    h(
      'div',
      { class: 'row' },
      button('get-code', 'Get a code', 'secondary', () => open(CONNECT_PAGE)),
    ),
    form(
      (values) => {
        const code = String(values.get('code')).toUpperCase().replace(/[\s-]/g, '');
        if (!PAIRING_CODE_PATTERN.test(code)) {
          problem = 'The code has 8 letters and numbers.';
          return render();
        }
        void run(async () => {
          const { token, accountLabel } = await api.pair(code, browserName());
          account = { token, label: accountLabel };
          await chrome.storage.local.set({ [ACCOUNT_KEY]: account });
        }).then(() => account && lookUp());
      },
      h(
        'div',
        { class: 'field' },
        h('label', { for: 'code' }, 'Code'),
        h('input', {
          type: 'text',
          id: 'code',
          name: 'code',
          value: draft.get('code'),
          oninput: remember,
          class: 'code',
          maxlength: '12',
          autocomplete: 'off',
          required: true,
        }),
      ),
      h('div', { class: 'row' }, button('connect', 'Connect', 'primary')),
    ),
  ];
}

function nobodyScreen() {
  return [
    h('h1', {}, visit ? 'That is not a LinkedIn profile' : 'Open a LinkedIn profile'),
    h('p', {}, 'Go to someone’s profile on LinkedIn, then click the Rolish icon in the toolbar.'),
    h(
      'p',
      { class: 'note' },
      'The panel takes the address of that page and nothing else, and only when you click.',
    ),
  ];
}

function editScreen(answer: PersonResponse, profileUrl: string) {
  const { person } = answer;
  return [
    h('h1', {}, person?.name || shortName(profileUrl)),
    h(
      'p',
      {},
      person
        ? 'Where do they work? Type it from the page: Rolish does not read LinkedIn.'
        : 'Not in your network on Rolish yet. Type what you see on the page: Rolish does not read LinkedIn.',
    ),
    form(
      (values) => {
        const typed = (name: string) => String(values.get(name) ?? '').trim();
        void run(async (isCurrent) => {
          const saved = await api.save({
            profileUrl,
            company: typed('company'),
            position: typed('position'),
            ...(person ? {} : { name: typed('name') }),
          });
          if (!isCurrent()) return;
          show(saved);
          await write(isCurrent);
        });
      },
      !person && field('Name', 'name', '', { max: 200 }),
      field('Company', 'company', person?.companyName ?? '', { max: 200, list: 'companies' }),
      h(
        'datalist',
        { id: 'companies' },
        ...answer.companies.map((name) => h('option', { value: name })),
      ),
      field('Job title', 'position', person?.position ?? '', { max: 400, isOptional: true }),
      h(
        'div',
        { class: 'row' },
        button('save', 'Save', 'primary'),
        Boolean(person?.companyName) &&
          button('cancel', 'Cancel', 'ghost', () => {
            isEditing = false;
            draft = new Map();
            problem = null;
            render();
          }),
      ),
      h('p', { class: 'note' }, 'Only you can see this.'),
    ),
  ];
}

function choice(name: string, label: string, isChosen: boolean, onchange: () => void) {
  return h(
    'label',
    { class: 'choice' },
    h('input', { type: 'radio', name, checked: isChosen, onchange }),
    h('span', {}, label),
  );
}

function personScreen(answer: PersonResponse) {
  const person = answer.person as NonNullable<PersonResponse['person']>;
  const choose = (change: () => void) => () => {
    change();
    if (isOwnText) return render();
    void run(write);
  };
  const box = h('textarea', {
    id: 'message',
    oninput: (event: Event) => {
      text = (event.target as HTMLTextAreaElement).value;
      if (isOwnText && !isCopied) return;
      isOwnText = true;
      isCopied = false;
      render();
    },
  });
  box.value = text;
  return [
    h('h1', {}, person.name),
    h('p', {}, [person.position, person.companyName].filter(Boolean).join(' at ')),
    link('change', 'Change', () => {
      isEditing = true;
      draft = new Map();
      render();
    }),
    answer.jobs.length > 0
      ? h(
          'fieldset',
          {},
          h('legend', {}, `Your matches at ${person.companyName}`),
          ...answer.jobs.map((job) =>
            h(
              'div',
              { class: 'job' },
              choice(
                'job',
                job.title,
                roleId === job.roleId,
                choose(() => (roleId = job.roleId)),
              ),
              job.pitchId === null
                ? link(`open-${job.roleId}`, 'Open the job', () => open(`/matches/${job.roleId}`))
                : link(`open-${job.roleId}`, 'Open your pitch', () =>
                    open(`/pitches/${job.pitchId}`),
                  ),
            ),
          ),
          choice(
            'job',
            'No particular job',
            roleId === null,
            choose(() => (roleId = null)),
          ),
        )
      : h('p', { class: 'note' }, `None of your matches is at ${person.companyName} right now.`),
    h(
      'fieldset',
      {},
      h('legend', {}, 'Ask for'),
      choice(
        'kind',
        'A short chat',
        kind === 'advice',
        choose(() => (kind = 'advice')),
      ),
      choice(
        'kind',
        'A referral',
        kind === 'referral',
        choose(() => (kind = 'referral')),
      ),
    ),
    h('div', { class: 'field' }, h('label', { for: 'message' }, 'Your message'), box),
    h(
      'div',
      { class: 'row' },
      button(
        'copy',
        isCopied ? 'Copied' : 'Copy the message',
        'primary',
        () => {
          void navigator.clipboard.writeText(text).then(
            () => {
              isCopied = true;
              render();
            },
            () => {
              problem = 'Chrome did not allow copying. Select the text and copy it yourself.';
              render();
            },
          );
        },
        isBusy || !text.trim(),
      ),
      !isBusy &&
        (isOwnText || !text) &&
        button('rewrite', isOwnText ? 'Write it again' : 'Try again', 'secondary', () => {
          void run(write);
        }),
    ),
    isOwnText &&
      h('p', { class: 'note' }, 'You changed this message, so choosing above does not replace it.'),
    h('p', { class: 'note' }, 'Paste it into LinkedIn and send it yourself. Rolish sends nothing.'),
  ];
}

function render(): void {
  // Drawing again must not take the keyboard away from what was in use.
  const active = document.activeElement;
  const hadFocus = app.contains(active);
  const focused =
    active instanceof HTMLInputElement && active.type === 'radio'
      ? `input[name="${active.name}"]:checked`
      : active?.id
        ? `#${active.id}`
        : null;
  const caret =
    active instanceof HTMLTextAreaElement ||
    (active instanceof HTMLInputElement && active.type === 'text')
      ? ([active.selectionStart, active.selectionEnd] as const)
      : null;
  accountLine.textContent = account ? account.label : '';
  const profileUrl = visit?.profileUrl ?? null;
  let screen: (Node | false | null)[];
  if (!account) screen = connectScreen();
  else if (!profileUrl) screen = nobodyScreen();
  else if (!found)
    screen = [
      h('h1', {}, shortName(profileUrl)),
      isBusy && h('p', {}, 'Looking…'),
      !isBusy && button('try-again', 'Try again', 'secondary', () => void lookUp()),
    ];
  else if (isEditing || !found.person) screen = editScreen(found, profileUrl);
  else screen = personScreen(found);
  app.replaceChildren(
    ...[
      problem !== null && h('p', { class: 'alert', role: 'alert' }, problem),
      ...screen,
      account && profileUrl
        ? h(
            'p',
            { class: 'about' },
            `About linkedin.com/in/${shortName(profileUrl)}. On another profile now? Click the Rolish icon again.`,
          )
        : null,
      account &&
        h(
          'div',
          { class: 'foot' },
          h('span', {}, `Connected as ${account.label}`),
          link('disconnect', 'Disconnect', () => void disconnect()),
        ),
    ].filter((item): item is Node => item instanceof Node),
  );
  app.setAttribute('aria-busy', String(isBusy));
  statusLine.textContent = isBusy ? 'Working…' : isCopied ? 'Copied' : '';
  if (!hadFocus) return;
  const back = focused ? app.querySelector<HTMLElement>(focused) : null;
  const heading = app.querySelector('h1');
  heading?.setAttribute('tabindex', '-1');
  (back ?? heading)?.focus();
  if (caret && (back instanceof HTMLInputElement || back instanceof HTMLTextAreaElement)) {
    back.setSelectionRange(...caret);
  }
}

async function disconnect(): Promise<void> {
  const token = account?.token;
  if (!token) return;
  turn += 1;
  isBusy = false;
  let isTold = true;
  try {
    await api.revoke();
  } catch (error) {
    isTold = error instanceof PanelApiError && error.code === 'unauthorised';
  }
  await forget(token);
  problem = isTold
    ? null
    : 'Rolish could not be reached. To finish, remove this browser on Rolish: Network, then Side panel.';
  render();
}

async function begin(): Promise<void> {
  const { id } = await chrome.windows.getCurrent();
  const key = visitKey(id as number);
  chrome.storage.session.onChanged.addListener((changes) => {
    const change = changes[key];
    if (!change) return;
    const next = (change.newValue as Visit | undefined) ?? null;
    const isSamePerson = next?.profileUrl === visit?.profileUrl;
    visit = next;
    // A second click on the same person must not wipe what is being written about them.
    if (!(isSamePerson && found && (isEditing || isOwnText))) void lookUp();
  });
  // Another window connected or disconnected this browser.
  chrome.storage.local.onChanged.addListener((changes) => {
    const change = changes[ACCOUNT_KEY];
    if (!change) return;
    const next = (change.newValue as Account | undefined) ?? null;
    if (next?.token === account?.token) return;
    account = next;
    void lookUp();
  });
  const [saved, kept] = await Promise.all([
    chrome.storage.session.get(key),
    chrome.storage.local.get(ACCOUNT_KEY),
  ]);
  visit ??= (saved[key] as Visit | undefined) ?? null;
  account = (kept[ACCOUNT_KEY] as Account | undefined) ?? null;
  await lookUp();
}

void begin();
