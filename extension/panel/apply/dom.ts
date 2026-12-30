/**
 * Writing into a page, in the open: a value is set and the page is told once that it changed.
 * Nothing here imitates a hand, a mouse or a pace of typing, and nothing is hidden.
 */
import { normal, plain } from './match';
import type { Control } from './recipe';

export class Halted extends Error {}
let isHalted = false;
export const halt = () => void (isHalted = true);
/** They asked for it again. */
export const goOn = () => void (isHalted = false);
export const isHalt = () => isHalted;

export const wait = (ms: number) => new Promise<void>((done) => setTimeout(done, ms));
/** Look until it is there. Null: it did not come. */
export async function until<T>(
  look: () => T | null | false | undefined,
  ms = 8000,
  every = 100,
): Promise<T | null> {
  for (const end = Date.now() + ms; ; await wait(every)) {
    if (isHalted) throw new Halted();
    const found = look();
    if (found) return found;
    if (Date.now() > end) return null;
  }
}

export const one = <T extends HTMLElement = HTMLElement>(
  where: string,
  root: ParentNode = document,
): T | null => root.querySelector<T>(where);
export const all = <T extends HTMLElement = HTMLElement>(
  where: string,
  root: ParentNode = document,
): T[] => [...root.querySelectorAll<T>(where)];
export const textOf = (it: Element | null | undefined): string => plain(it?.textContent ?? '');

export function isSeen(it: Element | null): it is HTMLElement {
  if (!it) return false;
  const { width, height, bottom, right } = it.getBoundingClientRect();
  // A closed CAPTCHA is kept far above the page, not hidden.
  if (width < 2 || height < 2 || bottom + scrollY < 0 || right + scrollX < 0) return false;
  return it.checkVisibility({ opacityProperty: true, visibilityProperty: true });
}

type Field = HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement;
const tell = (it: HTMLElement, name: string) =>
  it.dispatchEvent(new Event(name, { bubbles: true }));

const isSameNumber = (shown: string, given: string) => {
  const [a, b] = [shown.replace(/\D/g, ''), given.replace(/\D/g, '')];
  return a.length >= 7 && b.endsWith(a);
};
/** Set a value the way the page's own framework notices. */
export function setValue(it: Field, value: string): boolean {
  const kind =
    it instanceof HTMLTextAreaElement
      ? HTMLTextAreaElement
      : it instanceof HTMLSelectElement
        ? HTMLSelectElement
        : HTMLInputElement;
  Object.getOwnPropertyDescriptor(kind.prototype, 'value')?.set?.call(it, value);
  tell(it, 'input');
  tell(it, 'change');
  // A phone field may space the number its own way. The digits are what counts.
  if (it instanceof HTMLInputElement && it.type === 'tel') return isSameNumber(it.value, value);
  return it.value === value;
}

export const key = (it: HTMLElement, name: string) =>
  it.dispatchEvent(new KeyboardEvent('keydown', { key: name, bubbles: true, cancelable: true }));

export function setFile(input: HTMLInputElement, file: File): void {
  const carried = new DataTransfer();
  carried.items.add(file);
  input.files = carried.files;
  tell(input, 'input');
  tell(input, 'change');
}

const same = (a: string, b: string) => normal(a) === normal(b);
const choiceText = (it: HTMLInputElement) =>
  textOf(it.labels?.[0] ?? it.closest('label')) || it.value;

type Described = Pick<Control, 'label' | 'isRequired' | 'field'>;

/** Text, a list, one of several, several of several: what every form has. */
export function nativeControl(block: HTMLElement, described: Described): Control | null {
  const inputs = all<HTMLInputElement>('input[type=radio],input[type=checkbox]', block).filter(
    (it) => !it.disabled,
  );
  if (inputs.length > 0) {
    const kind = inputs.some(({ type }) => type === 'radio') ? 'one' : 'many';
    // One box alone is a yes or nothing: its own words are the question's.
    const isTick = kind === 'many' && inputs.length === 1;
    const names = () => (isTick ? ['Yes'] : inputs.map(choiceText));
    return {
      ...described,
      kind,
      options: async () => names(),
      put: async (values) => {
        inputs.forEach((it, index) => {
          const isWanted = values.some((value) => same(value, names()[index] ?? ''));
          if (it.checked !== isWanted && (isWanted || it.type === 'checkbox')) it.click();
        });
        return inputs.every(
          (it, index) => it.checked === values.some((value) => same(value, names()[index] ?? '')),
        );
      },
    };
  }
  const list = one<HTMLSelectElement>('select', block);
  if (list && !list.disabled) {
    const real = () => [...list.options].filter(({ value, disabled }) => value && !disabled);
    return {
      ...described,
      kind: list.multiple ? 'many' : 'one',
      options: async () => real().map(({ text }) => text),
      put: async (values) => {
        const wanted = real().filter(({ text }) => values.some((value) => same(value, text)));
        if (list.multiple) {
          for (const option of list.options) option.selected = wanted.includes(option);
          tell(list, 'change');
          return wanted.length === values.length;
        }
        return wanted.length === 1 && setValue(list, wanted[0]?.value ?? '');
      },
    };
  }
  const field = one<HTMLInputElement | HTMLTextAreaElement>(
    'textarea,input:not([type=hidden],[type=file],[type=search],[role=combobox],[aria-hidden=true])',
    block,
  );
  if (!field || field.disabled || field.readOnly) return null;
  return {
    ...described,
    kind: 'text',
    options: async () => [],
    put: async (values) => {
      const value = values[0] ?? '';
      // An answer that is cut, or that the field does not take, is not what they said.
      if (field.maxLength >= 0 && value.length > field.maxLength) return false;
      if (!setValue(field, field instanceof HTMLTextAreaElement ? value : plain(value)))
        return false;
      return field.checkValidity();
    },
  };
}

/** Required fields the recipe did not account for. They are asked like any other question. */
export function leftOver(form: HTMLElement, known: readonly HTMLElement[]): Control[] {
  const found = new Map<string, HTMLElement>();
  for (const it of all<HTMLInputElement>('input,textarea,select', form)) {
    const isMust = it.required || it.getAttribute('aria-required') === 'true';
    if (!isMust || ['hidden', 'file'].includes(it.type) || it.getAttribute('aria-hidden')) continue;
    if (known.some((block) => block.contains(it))) continue;
    found.set(it.name || it.id || String(found.size), it);
  }
  // Choices made of buttons have no field at all.
  const groups = all('[role=radiogroup][aria-required=true],[role=group][aria-required=true]', form)
    .filter((it) => !known.some((block) => block.contains(it)) && !one('input,select,textarea', it))
    .flatMap((it) => {
      const named = document.getElementById(it.getAttribute('aria-labelledby') ?? '');
      const label = textOf(named) || it.getAttribute('aria-label') || textOf(it);
      return mustAsk({ label, isRequired: true, field: null });
    });
  const fields = [...found.values()].flatMap((it) => {
    const { type, name } = it as HTMLInputElement;
    let block = it.closest<HTMLElement>('fieldset,li,label,div') ?? form;
    if (['radio', 'checkbox'].includes(type) && name) {
      // Up to what holds all of its choices, and one more for the question over them.
      const group = all(`input[name="${CSS.escape(name)}"]`, form);
      while (block !== form && !group.every((other) => block.contains(other))) {
        block = block.parentElement ?? form;
      }
      if (group.length > 1 && block !== form && !one('legend', block)) {
        block = block.parentElement ?? form;
      }
    }
    const label =
      textOf(one('legend', block)) ||
      textOf((it as HTMLInputElement).labels?.[0]) ||
      it.getAttribute('aria-label') ||
      textOf(block);
    return nativeControlOr(block, { label, isRequired: true, field: null });
  });
  return [...fields, ...groups];
}

/** The same, as a list. A field that cannot be used, and must be, is still asked about. */
export function nativeControlOr(block: HTMLElement, described: Described): Control[] {
  const control = nativeControl(block, described);
  if (control) return [control];
  return mustAsk(described);
}
/** A field nobody here can fill in: a second file, or something not known. Never passed over. */
export const mustAsk = (described: Described): Control[] =>
  described.isRequired
    ? [
        {
          ...described,
          kind: 'text',
          options: async () => [],
          put: async () => false,
          byHand: true,
        },
      ]
    : [];
