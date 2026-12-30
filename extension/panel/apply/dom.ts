/**
 * Writing into a page, in the open: a value is set and the page is told once that it changed.
 * Nothing here imitates a hand, a mouse or a pace of typing, and nothing is hidden.
 */
import { normal, pickPlace, plain } from './match';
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
/** The page, and the part of it that LinkedIn keeps in an open shadow root. */
const roots = (): ParentNode[] => {
  const inner = document.getElementById('interop-outlet')?.shadowRoot;
  return inner ? [document, inner] : [document];
};
export const deep = <T extends HTMLElement = HTMLElement>(where: string): T[] =>
  roots().flatMap((root) => all<T>(where, root));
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

/** "Select an option" is not an option. */
const NO_CHOICE = /^((please )?(select|choose)( (an? )?(option|one|answer|value))?)?$/;
export const isNoChoice = (text: string): boolean => NO_CHOICE.test(normal(text));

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
      current: () =>
        inputs
          .filter((it) => it.checked)
          .map(choiceText)
          .join(', '),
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
    const real = () =>
      [...list.options].filter(
        ({ value, disabled, text }) => value && !disabled && !isNoChoice(text),
      );
    return {
      ...described,
      kind: list.multiple ? 'many' : 'one',
      options: async () => real().map(({ text }) => text),
      current: () => real().find(({ selected }) => selected)?.text ?? '',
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
    current: () => field.value,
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

/** A field with a list the site looks up while one types, such as a place. Text alone is nothing. */
export function lookUp(
  input: HTMLInputElement,
  described: Described,
  results: () => HTMLElement[],
): Control {
  const take = async (value: string, find: (names: string[]) => string | null) => {
    input.focus();
    setValue(input, value.split(',')[0]?.trim() ?? value);
    const name = await until(() => find(results().map(textOf)), 6000);
    const result = results().find((it) => name && same(textOf(it), name));
    if (!result) {
      setValue(input, '');
      return false;
    }
    result.click();
    return (await until(() => same(input.value, name ?? ''), 1500)) !== null;
  };
  return {
    ...described,
    kind: 'text',
    options: async () => [],
    current: () => input.value,
    put: ([value = '']) => take(value, (names) => pickPlace(value, names)),
  };
}

/** Words on a page that says them twice, once to look at and once to be read aloud. */
export function said(it: Element | null | undefined): string {
  const seen = it ? textOf(one('[aria-hidden=true]', it)) : '';
  const words = (seen.length > 2 ? seen : textOf(it)).replace(/([^(])\brequired$/i, '$1').trim();
  return /^(.{3,}?)\s?\1$/.exec(words)?.[1] ?? words;
}

/** A label may stand around its own field: the words of a list in it are not the question's. */
function labelOf(it: HTMLElement): HTMLElement | null {
  const label = (it as HTMLInputElement).labels?.[0]?.cloneNode(true) as HTMLElement | undefined;
  all('select,textarea,datalist', label ?? document.createElement('i')).forEach((one) =>
    one.remove(),
  );
  return label ?? null;
}

/**
 * Put a file into a list of files kept on the site, and see that this one is chosen. An older one
 * of the same name may be another resume, so one more of that name has to appear.
 */
export async function addToList(
  form: () => HTMLElement | null,
  input: HTMLInputElement,
  file: File,
): Promise<boolean> {
  const count = () => textOf(form()).split(file.name).length - 1;
  const before = count();
  setFile(input, file);
  if ((await until(() => count() > before, 30_000)) === null) return false;
  const radios = () => all<HTMLInputElement>('input[type=radio]', form() ?? document);
  /** As far around its round as there is no other. */
  const card = (radio: HTMLInputElement) => {
    let box: HTMLElement = radio;
    for (let up = box.parentElement; up; up = up.parentElement) {
      if (all('input[type=radio]', up).length > 1 || up === form()) break;
      box = up;
    }
    return box;
  };
  // The newest stands first.
  const mine = () => radios().find((it) => textOf(card(it)).includes(file.name));
  const isChosen = () => {
    const radio = mine();
    if (!radio) return radios().length === 0;
    const box = card(radio);
    return (
      radio.checked ||
      box.matches('[class*="--selected"]') ||
      one('[class*="--selected"]', box) !== null
    );
  };
  if (await until(isChosen, 1500)) return true;
  mine()?.click();
  return (await until(isChosen, 3000)) !== null;
}

const FIELDS =
  'select,textarea,input:not([type=hidden],[type=file],[type=search],[type=submit],[type=button])';
const MUST = /[*✱]\s*$|\brequired\s*$|\(required\)/i;
const WRONG = '[role=alert],[class*=inline-feedback--error],[class*=error-message],[id$=-error]';

export interface Plain {
  block: HTMLElement;
  fields: HTMLElement[];
  control: Control;
  /** The page says that this one is not right, or not there. */
  isWrong: () => boolean;
}
/**
 * The questions of a form of which we know no names: each field, with the words that belong to it
 * by the rules of HTML. Fields that nobody can see are not filled in: they are there for bots.
 */
export function plainFields(form: HTMLElement, isOurs: (it: HTMLElement) => boolean): Plain[] {
  const fields = all<HTMLInputElement>(FIELDS, form).filter((it) => {
    const isChoice = it.type === 'radio' || it.type === 'checkbox';
    // The round of a choice is often drawn by the page, and its own one hidden.
    const isThere = [it, ...(isChoice ? (it.labels ?? []) : [])].some(isSeen);
    return isThere && !it.disabled && isOurs(it);
  });
  const done = new Set<HTMLElement>();
  return fields.flatMap((it): Plain[] => {
    if (done.has(it)) return [];
    const isChoice = it.type === 'radio' || it.type === 'checkbox';
    const box = isChoice
      ? it.closest<HTMLElement>('fieldset,[role=radiogroup],[role=group]')
      : null;
    const mine = !isChoice
      ? [it]
      : fields.filter(
          (other) =>
            other === it ||
            (box && form.contains(box) ? box.contains(other) : it.name && other.name === it.name),
        );
    mine.forEach((other) => done.add(other));
    // As far up as there is nothing but this question.
    let block: HTMLElement = it;
    for (let up = it.parentElement; up && up !== form && form.contains(up); up = up.parentElement) {
      if (fields.some((other) => up?.contains(other) && !mine.includes(other))) break;
      block = up;
    }
    const byId = (box ?? it)
      .getAttribute('aria-labelledby')
      ?.split(/\s+/)
      .map((id) => (it.getRootNode() as Document | ShadowRoot).getElementById(id))
      .find(Boolean);
    const isOneTick = it.type === 'checkbox' && mine.length === 1;
    const over =
      said(one('legend', box ?? block)) ||
      (isChoice && !isOneTick ? '' : said(labelOf(it))) ||
      said(byId) ||
      (box ?? it).getAttribute('aria-label') ||
      said(block);
    const raw = `${textOf(one('legend', box ?? block))} ${isChoice && !isOneTick ? '' : textOf(labelOf(it))}`;
    const described: Described = {
      label: over,
      isRequired:
        mine.some((other) => other.required || other.getAttribute('aria-required') === 'true') ||
        box?.getAttribute('aria-required') === 'true' ||
        MUST.test(raw.trim()),
      field: null,
    };
    const isList = it.getAttribute('role') === 'combobox' || it.getAttribute('aria-autocomplete');
    const results = () => {
      const list = it.getAttribute('aria-controls') ?? it.getAttribute('aria-owns');
      const at = list
        ? (it.getRootNode() as Document | ShadowRoot).getElementById(list)
        : one('[role=listbox]', block);
      return at ? all('[role=option]', at).filter(isSeen) : [];
    };
    const control =
      isList && it instanceof HTMLInputElement
        ? lookUp(it, described, results)
        : nativeControlOr(block === it ? (it.parentElement ?? form) : block, described)[0];
    if (!control) return [];
    const isWrong = () =>
      mine.some((other) => other.getAttribute('aria-invalid') === 'true') ||
      all(WRONG, block).some((note) => isSeen(note) && textOf(note) !== '');
    return [{ block, fields: mine, control, isWrong }];
  });
}

/**
 * Questions that must be answered and have no field we can use: a choice made of buttons only, or
 * another file. They are never passed over.
 */
export function missed(
  form: HTMLElement,
  found: readonly Plain[],
  isOurs: (it: HTMLElement) => boolean,
): Control[] {
  const known = found.flatMap(({ fields }) => fields);
  const words = all('label,legend,[class*=label]', form)
    .filter((it) => isSeen(it) && isOurs(it) && MUST.test(textOf(it)))
    .filter((it) => {
      // The nearest thing around these words with something to answer in it.
      let box: HTMLElement | null = it.parentElement;
      while (box && box !== form && !one('input,select,textarea,button,[role=button]', box)) {
        box = box.parentElement;
      }
      return !known.some((field) => box?.contains(field));
    })
    .map(said);
  const files = all<HTMLInputElement>('input[type=file]', form)
    .filter((it) => isOurs(it) && (it.required || it.getAttribute('aria-required') === 'true'))
    .map((it) => said(it.labels?.[0]) || 'A file');
  return [...new Set([...words, ...files])].flatMap((label) =>
    mustAsk({ label, isRequired: true, field: null }),
  );
}
