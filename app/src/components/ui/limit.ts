'use client';

import { useState, type ClipboardEvent, type FormEvent } from 'react';

type Box = HTMLTextAreaElement;

/** Said while this many characters or fewer are left. A small box says it later. */
const nearLimit = (max: number) => Math.min(200, Math.round(max / 5));

const count = (value: number) => value.toLocaleString('en-IN');

/** How much of a paste does not fit. The browser leaves its end out without a word. */
export function cutBy(
  box: { value: string; selectionStart: number; selectionEnd: number },
  pasted: string,
  max: number,
): number {
  // A line break is one character in the box, however it was copied.
  const added = pasted.replace(/\r\n?/g, '\n').length;
  const kept = box.value.length - (box.selectionEnd - box.selectionStart);
  return Math.max(0, kept + added - max);
}

/**
 * For a box with a limit: how many characters are left, once there are few, and what was left
 * out of a paste that did not fit. Used by every long box, so that none cuts in silence.
 */
export function useLimit(max: number | undefined, value: string | undefined, initial = '') {
  const [typed, setTyped] = useState(initial.length);
  const [cut, setCut] = useState(0);
  const length = value === undefined ? typed : value.length;
  const left = max === undefined ? Infinity : max - length;
  const watch =
    max === undefined
      ? {}
      : {
          onPaste: (event: ClipboardEvent<Box>) =>
            setCut(cutBy(event.currentTarget, event.clipboardData.getData('text/plain'), max)),
          onInput: (event: FormEvent<Box>) => {
            setTyped(event.currentTarget.value.length);
            const { inputType } = event.nativeEvent as InputEvent;
            if (inputType !== 'insertFromPaste') setCut(0);
          },
        };
  return {
    watch,
    left: max !== undefined && left <= nearLimit(max) ? `${count(Math.max(0, left))} left` : null,
    cut:
      cut > 0 && max !== undefined
        ? `The end of what you pasted did not fit: ${count(cut)} ${cut === 1 ? 'character was' : 'characters were'} left out. This box holds ${count(max)}.`
        : null,
  };
}
