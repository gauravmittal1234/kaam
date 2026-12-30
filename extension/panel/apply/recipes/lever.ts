/**
 * Lever, `jobs.lever.co/<company>/<id>/apply`. Read on 30 December 2026 on two public jobs,
 * without typing or sending; its "Application submitted!" page was opened by its address.
 *
 * Lever reads the resume and writes what it finds into empty fields, so the file goes first and
 * our own values after it.
 */
import {
  all,
  isSeen,
  key,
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

const FIELDS: Record<string, FieldKey> = {
  name: 'full',
  email: 'email',
  phone: 'phone',
  location: 'city',
  org: 'company',
  'urls[LinkedIn]': 'linkedin',
  'urls[GitHub]': 'github',
  'urls[Portfolio]': 'portfolio',
};

/** A place counts only when it is taken from Lever's own list. */
const place = (input: HTMLInputElement, control: Control): Control => ({
  ...control,
  put: async () => false,
  choose: async (value) => {
    input.focus();
    setValue(input, value.split(',')[0]?.trim() ?? value);
    // Lever looks places up on a key, not on a change.
    key(input, 'Unidentified');
    const options = () => all('.dropdown-location', input.parentElement ?? document);
    const name = await until(() => pickPlace(value, options().map(textOf)), 6000);
    const option = options().find((it) => name && normal(textOf(it)) === normal(name));
    if (!option) {
      setValue(input, '');
      return false;
    }
    option.dispatchEvent(new MouseEvent('mousedown', { bubbles: true, cancelable: true }));
    return one<HTMLInputElement>('#selected-location')?.value !== '';
  },
});

export const lever: Recipe = {
  site: 'lever',
  form: () => one('form#application-form'),
  open: async () => {
    if (!/\/apply\/?$/.test(location.pathname)) {
      const link = await until(() => one('a[data-qa="show-page-apply"]'), 10_000);
      if (!link) return { reason: 'changed_page' };
      link.click();
    }
    const form = await until(() => one('form#application-form'), 15_000);
    return form ? 'form' : { reason: 'changed_page' };
  },
  attach: async (file) => {
    const input = one<HTMLInputElement>('input#resume-upload-input[name=resume]');
    const block = input?.closest<HTMLElement>('.application-question');
    if (!input || !block) return false;
    setFile(input, file);
    const isWorking = () => isSeen(one('.resume-upload-working', block));
    await until(isWorking, 1000);
    if ((await until(() => !isWorking(), 30_000)) === null) return false;
    return input.files?.length === 1 && !isSeen(one('.resume-upload-oversize', block));
  },
  controls: (form) =>
    all('li.application-question', form).flatMap((block): Control[] => {
      if (block.matches('.awli-application-row') || one('input[name=resume]', block)) return [];
      const label = one('.application-label .text', block) ?? one('.application-label', block);
      const field = one<HTMLInputElement>('input:not([type=hidden]),textarea,select', block);
      const described = {
        label: textOf(label),
        isRequired: field?.required || one('.required,.required-field', block) !== null,
        field: FIELDS[field?.name ?? ''] ?? null,
      };
      // Buttons, a second file, or a kind of field we do not know.
      if (!field || field.type === 'file') return mustAsk(described);
      const controls = nativeControlOr(block, described);
      return field.id === 'location-input' ? controls.map((it) => place(field, it)) : controls;
    }),
  button: () => {
    const button = one<HTMLButtonElement>('#btn-submit[data-qa="btn-submit"]');
    return isSeen(button) && !button.disabled ? button : null;
  },
  confirmed: () => {
    const said = one('[data-qa="msg-submit-success"]');
    return /\/thanks\/?$/.test(location.pathname) && isSeen(said)
      ? textOf(said).slice(0, 200)
      : null;
  },
};
