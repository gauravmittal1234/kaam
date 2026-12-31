/**
 * Greenhouse, `job-boards.greenhouse.io/<company>/jobs/<number>`: the form stands under the job.
 * Read on 30 December 2026 on one public job, without typing or sending; its confirmation page
 * was opened by its address. Not seen: the page after a real press, and a form with checkboxes.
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
import { normal, pickDialCode, pickPlace, type FieldKey } from '../match';
import type { Control, Recipe } from '../recipe';

const FIELDS: Record<string, FieldKey> = {
  first_name: 'first',
  last_name: 'last',
  email: 'email',
  phone: 'phone',
  country: 'phone',
  'candidate-location': 'city',
};

/** The list that a "select" of Greenhouse opens under itself. */
const listed = (block: HTMLElement) =>
  all('[role=option],.select__option', block).filter(
    (it) => !it.closest('.iti') && !/disabled/.test(it.className),
  );

/** A "select" that is a text field with a list (react-select). */
function pickList(
  block: HTMLElement,
  input: HTMLInputElement,
  described: Pick<Control, 'label' | 'isRequired' | 'field'>,
): Control {
  const isMany = one('.select__value-container--is-multi', block) !== null;
  const open = async () => {
    if (listed(block).length > 0) return true;
    input.focus();
    key(input, 'ArrowDown');
    return (await until(() => listed(block).length > 0, 1500)) !== null;
  };
  const close = () => key(input, 'Escape');
  const shown = () => all('.select__single-value,.select__multi-value__label', block).map(textOf);
  const take = async (names: string[]) => {
    for (const name of names) {
      await open();
      const option = listed(block).find((it) => normal(textOf(it)) === normal(name));
      if (!option) return false;
      option.click();
      await until(() => shown().length > 0, 1500);
    }
    close();
    // A dialling code is shown shorter than it is listed: "India +91" becomes "+91" or a flag.
    return shown().length >= names.length;
  };
  const isPlace = input.id === 'candidate-location';
  const isCode = input.id === 'country';
  return {
    ...described,
    kind: isMany ? 'many' : 'one',
    options: async () => {
      // A list of places is looked up while one types. There is nothing to show before that.
      if (isPlace) return [];
      await open();
      const names = listed(block).map(textOf);
      close();
      return names;
    },
    put: async (values) => {
      if (isPlace) return false;
      const isTaken = await take(values);
      return (
        isTaken &&
        (isCode || values.every((value) => shown().some((it) => normal(it) === normal(value))))
      );
    },
    ...(isPlace
      ? {
          choose: async (value: string) => {
            input.focus();
            setValue(input, value.split(',')[0]?.trim() ?? value);
            const name = await until(() => pickPlace(value, listed(block).map(textOf)), 6000);
            return name !== null && take([name]);
          },
        }
      : {}),
    ...(isCode
      ? {
          choose: async (phone: string) => {
            await open();
            const name = pickDialCode(phone, listed(block).map(textOf));
            if (name === null) close();
            return name !== null && take([name]);
          },
        }
      : {}),
  };
}

const BLOCKS = '.field-wrapper,.phone-input__country,.phone-input__phone,fieldset.checkbox';

export const greenhouse: Recipe = {
  site: 'greenhouse',
  form: () => one('form#application-form'),
  open: async () => {
    const form = await until(() => one('form#application-form'), 15_000);
    return form ? 'form' : { reason: 'changed_page' };
  },
  attach: async (file) => {
    const input = one<HTMLInputElement>('form#application-form input#resume[type=file]');
    const block = input?.closest<HTMLElement>('.file-upload');
    if (!input || !block) return false;
    setFile(input, file);
    // Greenhouse shows the name once it has the file.
    return (await until(() => textOf(block).includes(file.name), 20_000)) !== null;
  },
  controls: (form) => {
    const blocks = all(BLOCKS, form).filter((block) => !one(BLOCKS, block));
    return blocks.flatMap((block): Control[] => {
      if (one('.file-upload input#resume', block)) return [];
      const label = one('label.label,legend,.label', block);
      const isMarked =
        /\*\s*$/.test(textOf(label)) || one('.file-upload[aria-required=true]', block) !== null;
      // A second file, or a kind of field we do not know.
      if (one('.file-upload', block)) {
        return mustAsk({ label: textOf(label), isRequired: isMarked, field: null });
      }
      const list = one<HTMLInputElement>('input[role=combobox]:not([type=search])', block);
      const field =
        list ?? one<HTMLInputElement>('input:not([type=search]),textarea,select', block);
      if (!field) return mustAsk({ label: textOf(label), isRequired: isMarked, field: null });
      const described = {
        label: textOf(label),
        isRequired:
          field.getAttribute('aria-required') === 'true' ||
          field.required ||
          block.getAttribute('aria-required') === 'true' ||
          isMarked,
        field: FIELDS[field.id] ?? null,
      };
      return list ? [pickList(block, list, described)] : nativeControlOr(block, described);
    });
  },
  button: () => {
    const button = one<HTMLButtonElement>(
      'form#application-form .application--submit button[type=submit]',
    );
    return isSeen(button) && !button.disabled ? button : null;
  },
  confirmed: () =>
    /\/confirmation\/?$/.test(location.pathname) &&
    !one('form#application-form') &&
    isSeen(one('.confirmation'))
      ? (/your application has been received|thank you for applying/i.exec(
          textOf(one('.confirmation')),
        )?.[0] ?? 'Greenhouse showed its confirmation page')
      : null,
};
