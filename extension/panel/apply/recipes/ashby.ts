/**
 * Ashby, `jobs.ashbyhq.com/<company>/<id>/application`. Read on 30 December 2026 on two public
 * jobs, without typing or sending. Its class names are the ones Ashby keeps for its customers'
 * own styles, so they should last; the success and failure boxes are named in its public code.
 */
import {
  all,
  isSeen,
  mustAsk,
  nativeControlOr,
  one,
  setFile,
  setValue,
  textOf,
  until,
} from '../dom';
import { normal, pickPlace, type FieldKey } from '../match';
import type { Control, Recipe } from '../recipe';

const A = '.ashby-application-form';
const FIELDS: Record<string, FieldKey> = {
  _systemfield_name: 'full',
  _systemfield_email: 'email',
  _systemfield_phone: 'phone',
  _systemfield_location: 'city',
};
type Described = Pick<Control, 'label' | 'isRequired' | 'field'>;

/** Two buttons, one of them pressed in. */
function yesOrNo(box: HTMLElement, described: Described): Control {
  const buttons = all<HTMLButtonElement>(`${A}-input-yesno-option`, box);
  return {
    ...described,
    kind: 'one',
    options: async () => buttons.map(textOf),
    put: async ([value]) => {
      const button = buttons.find((it) => normal(textOf(it)) === normal(value ?? ''));
      if (!button) return false;
      if (button.getAttribute('aria-pressed') !== 'true') button.click();
      return (await until(() => button.getAttribute('aria-pressed') === 'true', 1500)) !== null;
    },
  };
}

/** A field with a list that Ashby looks up, such as a place. */
function lookUp(input: HTMLInputElement, described: Described): Control {
  const results = () => all(`${A}-input-autocomplete-popup-result,[role=option]`);
  return {
    ...described,
    kind: 'one',
    options: async () => [],
    put: async () => false,
    choose: async (value) => {
      input.focus();
      setValue(input, value.split(',')[0]?.trim() ?? value);
      const name = await until(() => pickPlace(value, results().map(textOf)), 6000);
      const result = results().find((it) => name && normal(textOf(it)) === normal(name));
      if (!result) {
        setValue(input, '');
        return false;
      }
      result.click();
      return (await until(() => normal(input.value) === normal(name ?? ''), 1500)) !== null;
    },
  };
}

export const ashby: Recipe = {
  site: 'ashby',
  form: () => one(`${A}-container`),
  open: async () => {
    const look = () => one(`${A}-container ${A}-field-entry`);
    if (!/\/application\/?$/.test(location.pathname)) {
      const link = await until(() => look() ?? one('a[href$="/application"]'), 15_000);
      if (link instanceof HTMLAnchorElement) link.click();
    }
    return (await until(look, 15_000)) ? 'form' : { reason: 'changed_page' };
  },
  attach: async (file) => {
    // Not the box at the top, "Autofill from resume": that one writes into the form by itself.
    const input = one<HTMLInputElement>(`${A}-container input#_systemfield_resume[type=file]`);
    const block = input?.closest<HTMLElement>(`${A}-field-entry`);
    if (!input || !block) return false;
    setFile(input, file);
    // The button to take it away again comes once it has arrived.
    return (
      (await until(
        () =>
          textOf(one(`${A}-input-file-item-name`, block)).includes(file.name) &&
          one(`${A}-input-file-item-delete`, block),
        30_000,
      )) !== null
    );
  },
  controls: (form) =>
    all(`${A}-field-entry`, form).flatMap((block): Control[] => {
      if (one('input#_systemfield_resume', block)) return [];
      const title = one(`${A}-question-title`, block);
      const described = {
        label: textOf(title),
        isRequired:
          /(^|\s)_required_/.test(title?.className ?? '') || one('[required]', block) !== null,
        field: FIELDS[block.dataset.fieldPath ?? ''] ?? null,
      };
      // A second file.
      if (one('input[type=file]', block)) return mustAsk(described);
      const buttons = one(`${A}-input-yesno`, block);
      if (buttons) return [yesOrNo(buttons, described)];
      const input = one<HTMLInputElement>('input[role=combobox]', block);
      if (input) return [lookUp(input, described)];
      return nativeControlOr(block, described);
    }),
  button: () => {
    const button = one<HTMLButtonElement>(`${A}-submit-button`);
    return isSeen(button) && !button.disabled ? button : null;
  },
  confirmed: () => {
    const box = one(`${A}-success-container`);
    // The words in it are the company's own. Its place on the page is Ashby's.
    return isSeen(box) ? textOf(box).slice(0, 200) || 'Success' : null;
  },
};
