'use client';

import { useState, type ReactNode } from 'react';
import { Button, Icon, TextAreaField, type ButtonVariant } from '@/components/ui';
import { reach } from './reach';
import styles from './copy-brief.module.css';

type Loaded = { ok: true; text: string } | { ok: false; error: string };

/**
 * Put text that is still being fetched on the clipboard. Safari allows it only when the clipboard
 * is asked for in the press itself, with the text as a promise.
 */
async function copyWhenLoaded(loading: Promise<Loaded>): Promise<boolean> {
  const words = loading.then((result) => {
    if (!result.ok) throw new Error('nothing to copy');
    return result.text;
  });
  try {
    if (typeof ClipboardItem !== 'undefined' && navigator.clipboard?.write) {
      const blob = words.then((text) => new Blob([text], { type: 'text/plain' }));
      await navigator.clipboard.write([new ClipboardItem({ 'text/plain': blob })]);
      return true;
    }
  } catch {
    // Some browsers take only plain text: try that too.
  }
  try {
    await navigator.clipboard.writeText(await words);
    return true;
  } catch {
    return false;
  }
}

/**
 * A brief for the person's own AI: one press copies it, and a line says what to do next. Where
 * the browser does not allow copying, the text is shown to be copied by hand.
 */
export function CopyBrief({
  load,
  label = 'Copy a brief for my AI',
  variant = 'quiet',
  next,
  testId,
}: {
  load: () => Promise<Loaded>;
  label?: string;
  variant?: ButtonVariant;
  /** What to do with it, once it is copied. */
  next: ReactNode;
  testId?: string;
}) {
  const [isBusy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  /** Null: not asked for yet. A text: it could not be copied, so here it is. */
  const [copied, setCopied] = useState<true | string | null>(null);
  const press = async () => {
    setBusy(true);
    setError(null);
    const loading = reach(load);
    const isCopied = await copyWhenLoaded(loading);
    const result = await loading;
    setBusy(false);
    if (!result.ok) setError(result.error);
    else setCopied(isCopied ? true : result.text);
  };
  return (
    <div className={styles.brief}>
      <Button size="sm" variant={variant} busy={isBusy} data-testid={testId} onClick={press}>
        <Icon name={copied === true ? 'check' : 'copy'} size="sm" />
        {copied === true ? 'Copied. Copy again' : label}
      </Button>
      <p role="alert" className={styles.error} hidden={!error}>
        {error}
      </p>
      <div role="status">
        {copied === null ? null : <p className={styles.next}>{next}</p>}
        {typeof copied === 'string' ? (
          <TextAreaField
            label="Your browser did not allow copying. Select this and copy it."
            name="brief"
            rows={6}
            readOnly
            value={copied}
            onFocus={(event) => event.currentTarget.select()}
          />
        ) : null}
      </div>
    </div>
  );
}
