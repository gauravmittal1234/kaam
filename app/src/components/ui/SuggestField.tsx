'use client';

import {
  useEffect,
  useId,
  useRef,
  useState,
  type ChangeEvent,
  type InputHTMLAttributes,
  type KeyboardEvent,
  type ReactNode,
} from 'react';
import { Field, type FieldProps } from './Field';
import styles from './SuggestField.module.css';

/** What a list under a field can show without becoming a list to read. */
const SHOWN = 6;

export interface SuggestFieldProps extends Omit<FieldProps, 'value' | 'onChange' | 'list'> {
  value: string;
  onChange: (value: string) => void;
  /** Offered while typing. Anything else may be typed as well. */
  suggestions?: readonly string[];
  /** Finds what to offer instead, where words stand for other words: "Bangalore". */
  find?: (typed: string) => string[];
}

/** Those with a word that starts with each typed word; all of them for nothing typed. */
export function suggestionsFor(suggestions: readonly string[], typed: string): string[] {
  const wanted = typed.toLowerCase().split(/\s+/).filter(Boolean);
  return suggestions
    .filter((one) => {
      const words = one.toLowerCase().split(/[\s(]+/);
      return wanted.every((part) => words.some((word) => word.startsWith(part)));
    })
    .slice(0, SHOWN);
}

type SuggestProps = Pick<SuggestFieldProps, 'value' | 'onChange' | 'suggestions' | 'find'> & {
  className?: string;
  /** The field itself, with what it needs to work the list. */
  children: (input: InputHTMLAttributes<HTMLInputElement>) => ReactNode;
};

/**
 * A text field that offers answers while typing, in the look of our own menus: the browser's
 * own list (`<datalist>`) has an arrow and a face of its own on every system.
 */
export function SuggestField({
  value,
  onChange,
  suggestions,
  find,
  className,
  ...rest
}: SuggestFieldProps) {
  return (
    <Suggest {...{ value, onChange, suggestions, find, className }}>
      {(input) => <Field {...rest} {...input} value={value} />}
    </Suggest>
  );
}

/** The same list under any field, such as a gap in a sentence. */
export function Suggest({
  value,
  onChange,
  suggestions = [],
  find,
  className,
  children,
}: SuggestProps) {
  const id = useId();
  const [isOpen, setOpen] = useState(false);
  const [at, setAt] = useState(-1);
  const found = (find ? find(value) : suggestionsFor(suggestions, value)).filter(
    (one) => one !== value,
  );
  const isShown = isOpen && found.length > 0;
  const list = useRef<HTMLUListElement>(null);
  // In a dialog that scrolls, the list would open under its lower edge.
  useEffect(() => {
    if (isShown) list.current?.scrollIntoView?.({ block: 'nearest' });
  }, [isShown]);

  const choose = (one: string) => {
    onChange(one);
    setOpen(false);
    setAt(-1);
  };
  const onKeyDown = (event: KeyboardEvent<HTMLInputElement>) => {
    const step = event.key === 'ArrowDown' ? 1 : event.key === 'ArrowUp' ? -1 : 0;
    if (step) {
      event.preventDefault();
      if (!isShown) setOpen(true);
      if (found.length > 0) {
        setAt(
          at < 0 ? (step > 0 ? 0 : found.length - 1) : (at + step + found.length) % found.length,
        );
      }
    } else if (isShown && event.key === 'Enter' && found[at]) {
      event.preventDefault();
      choose(found[at]);
    } else if (isShown && event.key === 'Escape') {
      // Closes the list only, not the dialog it stands in.
      event.preventDefault();
      event.stopPropagation();
      setOpen(false);
      setAt(-1);
    }
  };

  return (
    <div
      className={[styles.box, className].filter(Boolean).join(' ')}
      onBlur={(event) => {
        if (event.currentTarget.contains(event.relatedTarget)) return;
        setOpen(false);
        setAt(-1);
      }}
    >
      {children({
        value,
        role: 'combobox',
        'aria-autocomplete': 'list',
        'aria-expanded': isShown,
        'aria-controls': `${id}list`,
        'aria-activedescendant': isShown && found[at] ? `${id}${at}` : undefined,
        autoComplete: 'off',
        onChange: (event: ChangeEvent<HTMLInputElement>) => {
          onChange(event.target.value);
          setOpen(true);
          setAt(-1);
        },
        onClick: () => setOpen(true),
        onKeyDown,
      })}
      <ul
        ref={list}
        id={`${id}list`}
        role="listbox"
        aria-label="Suggestions"
        className={styles.list}
        hidden={!isShown}
      >
        {found.map((one, index) => (
          <li
            key={one}
            id={`${id}${index}`}
            role="option"
            aria-selected={index === at}
            // Before the field loses the keyboard, which would close the list.
            onPointerDown={(event) => event.preventDefault()}
            onPointerMove={() => setAt(index)}
            onClick={({ currentTarget }) => {
              choose(one);
              currentTarget.parentElement?.parentElement?.querySelector('input')?.focus();
            }}
          >
            {one}
          </li>
        ))}
      </ul>
    </div>
  );
}
