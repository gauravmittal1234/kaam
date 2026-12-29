'use client';

import { useId, useLayoutEffect, useRef, type FormEvent, type ReactNode } from 'react';
import { Button } from './Button';
import { Icon } from './Icon';
import { useLimit } from './limit';
import styles from './Composer.module.css';

export interface ComposerProps {
  /** What the box is for. Read out, not shown. */
  label: string;
  placeholder?: string;
  value: string;
  onChange: (value: string) => void;
  onSend: () => void;
  /** What the button does, in a word or two: "Send", "Review reply". */
  sendLabel?: string;
  /** What is under way: the text cannot go twice. */
  isBusy?: boolean;
  /** One quiet button at the left: "Draft for me". */
  assist?: ReactNode;
  /** One short line under the box: who reads it, or what happens next. */
  note?: ReactNode;
  error?: string | null;
  limit?: number;
  name?: string;
  testId?: string;
  sendTestId?: string;
}

/**
 * The place to write, at the foot of a conversation. It grows with the text up to a third of the
 * window. Control or Command with Enter sends; Enter alone is a new line.
 */
export function Composer({
  label,
  placeholder = 'Write a message',
  value,
  onChange,
  onSend,
  sendLabel = 'Send',
  isBusy = false,
  assist,
  note,
  error,
  limit,
  name = 'body',
  testId,
  sendTestId,
}: ComposerProps) {
  const id = useId();
  const box = useRef<HTMLTextAreaElement>(null);
  const isEmpty = value.trim() === '';
  const { watch, left, cut } = useLimit(limit, value);

  useLayoutEffect(() => {
    const element = box.current;
    // Browsers that cannot do this by themselves.
    if (!element || CSS.supports('field-sizing', 'content')) return;
    element.style.height = 'auto';
    element.style.height = `${element.scrollHeight}px`;
  }, [value]);

  const send = (event?: FormEvent) => {
    event?.preventDefault();
    if (isEmpty || isBusy) return;
    onSend();
    // The next thing is to write again, and the button is about to switch off.
    box.current?.focus();
  };

  return (
    <form className={styles.composer} onSubmit={send} data-testid={testId}>
      <div className={styles.box}>
        <label htmlFor={id} className="visually-hidden">
          {label}
        </label>
        <textarea
          ref={box}
          id={id}
          name={name}
          rows={1}
          value={value}
          placeholder={placeholder}
          maxLength={limit}
          {...watch}
          aria-describedby={note || error ? `${id}n` : undefined}
          aria-invalid={error ? true : undefined}
          onChange={(event) => onChange(event.target.value)}
          onKeyDown={(event) => {
            if (event.key === 'Enter' && (event.metaKey || event.ctrlKey)) {
              event.preventDefault();
              send();
            }
          }}
        />
        <div className={styles.foot}>
          {assist}
          <span className={styles.space} />
          {left ? (
            <span className={styles.left} role="status">
              {left}
            </span>
          ) : null}
          <Button
            type="submit"
            variant="primary"
            className={styles.send}
            busy={isBusy}
            disabled={isEmpty}
            data-testid={sendTestId}
          >
            {isBusy ? null : <Icon name="send" size="sm" />}
            {sendLabel}
          </Button>
        </div>
      </div>
      <div id={`${id}n`} className={styles.under}>
        <p role="alert" className={styles.error} hidden={!error}>
          {error}
        </p>
        <p role="status" className={styles.cut} hidden={!cut}>
          {cut}
        </p>
        {note ? <p>{note}</p> : null}
      </div>
    </form>
  );
}
