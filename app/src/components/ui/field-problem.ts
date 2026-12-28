'use client';

import { useCallback, useState, type SyntheticEvent } from 'react';

type Control = HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement;
export type Checked = Pick<Control, 'type' | 'validity'> & {
  min?: string;
  max?: string;
  minLength?: number;
};

const MISSING: Record<string, string> = {
  'select-one': 'Choose one.',
  radio: 'Choose one.',
  checkbox: 'Tick this to go on.',
  email: 'Enter an email address.',
  url: 'Enter a link.',
  number: 'Enter a number.',
  date: 'Choose a date.',
  'datetime-local': 'Choose a day and a time.',
};

/** Which of its own rules a control breaks, in our words. `missing` says what is asked for. */
export function problemOf(control: Checked, missing?: string): string | null {
  const { validity, type } = control;
  const isDay = type.startsWith('date');
  if (validity.valid) return null;
  if (validity.valueMissing) return missing ?? MISSING[type] ?? 'Fill this in.';
  if (validity.badInput) return isDay ? 'Choose a full date.' : 'Enter a number.';
  if (validity.typeMismatch) {
    return type === 'email'
      ? 'Enter a full email address, like name@company.com.'
      : 'Enter a full link, starting with https://';
  }
  if (validity.rangeUnderflow)
    return isDay ? 'Choose a later date.' : `Enter ${control.min} or more.`;
  if (validity.rangeOverflow)
    return isDay ? 'Choose an earlier date.' : `Enter ${control.max} or less.`;
  if (validity.stepMismatch && !isDay) return 'Enter a whole number.';
  if (validity.tooShort) return `Enter at least ${control.minLength} characters.`;
  return 'Check this and try again.';
}

const isControl = (target: EventTarget): target is Control =>
  target instanceof HTMLInputElement ||
  target instanceof HTMLSelectElement ||
  target instanceof HTMLTextAreaElement;

/** The first control the browser will not accept, in the order of the page. */
const firstInvalid = (form: HTMLFormElement | null) =>
  [...(form?.elements ?? [])].find(
    (element) => isControl(element) && element.willValidate && !element.validity.valid,
  );

/**
 * In place of the browser's own bubble: the reason stays beside the field, in our words, and goes
 * once the answer is right. The keyboard goes to the first field that needs a look. The rules are
 * still the attributes on the control, so a form without scripts is checked as before.
 */
export function useFieldProblem(missing?: string) {
  const [problem, setProblem] = useState<string | null>(null);
  const onInvalidCapture = useCallback(
    (event: SyntheticEvent) => {
      const control = event.target;
      if (!isControl(control)) return;
      event.preventDefault();
      setProblem(problemOf(control, missing));
      if (control !== (firstInvalid(control.form) ?? control)) return;
      control.focus({ preventScroll: true });
      // In the middle, clear of the bars at the top and the bottom.
      control.scrollIntoView({ block: 'center' });
    },
    [missing],
  );
  const onChangeCapture = useCallback(
    (event: SyntheticEvent) => {
      const control = event.target;
      if (isControl(control)) setProblem((now) => (now ? problemOf(control, missing) : now));
    },
    [missing],
  );
  return { problem, watch: { onInvalidCapture, onChangeCapture } };
}
