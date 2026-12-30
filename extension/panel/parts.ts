/** The small pieces every screen of the panel is made of. Plain DOM, never HTML from a string. */
import { h } from '../src/dom';
import { icon } from './draw';

export type Child = Node | string | null | false | undefined;

export interface ButtonOptions {
  look?: 'main' | 'line' | 'quiet';
  icon?: string;
  busy?: boolean;
  disabled?: boolean;
  /** Keeps the focus on this button when the screen is drawn again. */
  key?: string;
  label?: string;
  pressed?: boolean;
}
export const button = (text: string, act: () => void, options: ButtonOptions = {}) =>
  h(
    'button',
    {
      type: 'button',
      class: `btn ${options.look ?? 'line'}`,
      id: options.key ? `b-${options.key}` : undefined,
      disabled: options.disabled === true || options.busy === true,
      'aria-busy': options.busy ? 'true' : undefined,
      'aria-label': options.label,
      'aria-pressed': options.pressed === undefined ? undefined : String(options.pressed),
      onclick: act,
    },
    options.icon ? icon(options.icon) : null,
    h('span', {}, text),
  );

const TINTS = 7;
const tintOf = (name: string) =>
  [...name].reduce((total, char) => (total * 31 + char.charCodeAt(0)) % 9973, 7) % TINTS;
const initials = (name: string) =>
  name
    .trim()
    .split(/\s+/)
    .map((word) => word.charAt(0))
    .join('')
    .slice(0, 2)
    .toUpperCase() || '?';

export const face = (name: string) =>
  h('span', { class: `face t${tintOf(name)}`, 'aria-hidden': 'true' }, initials(name));
export const company = (name: string) =>
  h(
    'span',
    { class: `face square t${tintOf(name)}`, 'aria-hidden': 'true' },
    name.trim().charAt(0).toUpperCase() || '?',
  );

export const section = (title: string, act: Node | null, ...children: Child[]) =>
  h('section', {}, h('div', { class: 'head' }, h('h2', {}, title), act), ...children);

export interface FieldOptions {
  value: string;
  onInput: (value: string) => void;
  type?: 'text' | 'date' | 'email' | 'url';
  max: number;
  rows?: number;
  hint?: string;
  /** The page did not say it, and the job cannot be saved without it. */
  missing?: boolean;
  min?: string;
  latest?: string;
  required?: boolean;
}
export function field(key: string, label: string, options: FieldOptions) {
  const { value, onInput, type = 'text', max, rows, hint, missing } = options;
  const shared = {
    id: `f-${key}`,
    name: key,
    maxlength: String(max),
    autocomplete: 'off',
    required: options.required,
    'aria-describedby': hint ? `h-${key}` : undefined,
    oninput: (event: Event) =>
      onInput((event.target as HTMLInputElement | HTMLTextAreaElement).value),
  };
  const control = rows
    ? h('textarea', { ...shared, rows: String(rows) })
    : h('input', { ...shared, type, min: options.min, max: options.latest });
  control.value = value;
  return h(
    'div',
    { class: 'field', 'data-missing': missing },
    h('label', { for: `f-${key}` }, label),
    control,
    hint ? h('p', { class: 'hint', id: `h-${key}` }, hint) : null,
  );
}

export function choice<T extends string>(
  key: string,
  label: string,
  options: readonly (readonly [T, string])[],
  value: T,
  onPick: (value: T) => void,
  /** More choices under a name of their own. */
  groups: readonly (readonly [string, readonly (readonly [T, string])[]])[] = [],
) {
  const select = h('select', {
    id: `f-${key}`,
    name: key,
    onchange: (event: Event) => onPick((event.target as HTMLSelectElement).value as T),
  });
  const toOption = ([name, text]: readonly [T, string]) => h('option', { value: name }, text);
  select.append(...options.map(toOption));
  for (const [name, items] of groups) {
    if (items.length > 0) select.append(h('optgroup', { label: name }, ...items.map(toOption)));
  }
  select.value = value;
  return h(
    'div',
    { class: 'field' },
    h('label', { for: `f-${key}` }, label),
    h('span', { class: 'pick' }, select, icon('down')),
  );
}

/** A few short choices side by side. */
export const chips = <T extends string>(
  key: string,
  legend: string,
  options: readonly (readonly [T, string])[],
  value: T,
  onPick: (value: T) => void,
) =>
  h(
    'fieldset',
    { class: 'chips' },
    h('legend', {}, legend),
    h(
      'div',
      {},
      ...options.map(([name, text]) =>
        h(
          'label',
          {},
          h('input', {
            type: 'radio',
            name: key,
            id: `c-${key}-${name}`,
            value: name,
            checked: name === value,
            onchange: () => onPick(name),
          }),
          h('span', {}, text),
        ),
      ),
    ),
  );

/** The shape of what is on its way. */
export const skeleton = (...rows: ('title' | 'line' | 'short' | 'box')[]) =>
  h(
    'div',
    { class: 'skeleton', 'aria-hidden': 'true' },
    ...rows.map((row) => h('i', { class: row })),
  );

export const notice = (tone: 'warn' | 'bad' | 'good' | 'plain', name: string, ...body: Child[]) =>
  h('div', { class: `notice ${tone}` }, icon(name), h('div', {}, ...body));

export const facts = (...items: (string | null | undefined | false)[]) =>
  items.filter(Boolean).join(' · ');

/** Today in India, and days from it, as YYYY-MM-DD. */
export const indiaDay = (daysOn = 0, now = Date.now()): string =>
  new Date(now + daysOn * 86_400_000 + 330 * 60_000).toISOString().slice(0, 10);
export const writeDay = (day: string): string =>
  new Intl.DateTimeFormat('en-GB', { day: 'numeric', month: 'long', timeZone: 'UTC' }).format(
    new Date(`${day}T00:00:00Z`),
  );

const REMINDERS = [
  ['', 'No'],
  ['1', 'Tomorrow'],
  ['3', 'In 3 days'],
  ['7', 'In a week'],
] as const;
/** When to be reminded of somebody. The day itself is kept, so the choice is found again by it. */
export function reminder(value: string, onPick: (day: string) => void) {
  const chosen = REMINDERS.find(([days]) => days && indiaDay(Number(days)) === value)?.[0] ?? '';
  return chips('remind', 'Remind me to get back to them', REMINDERS, chosen, (days) =>
    onPick(days ? indiaDay(Number(days)) : ''),
  );
}
