'use client';

import { useState } from 'react';
import { saveSessionNoteAction } from '@/app/actions/insiders';
import { Button, TextAreaField } from '@/components/ui';
import { SESSION_NOTE_MAX } from '../constants';
import styles from './insiders.module.css';
import { useRun } from './use-run';

/** What a person writes down for themselves, before the call and after it. */
export function SessionNote({ sessionId, note }: { sessionId: number; note: string }) {
  const [text, setText] = useState(note);
  const [saved, setSaved] = useState(note);
  const { pending, error, run } = useRun();
  const isChanged = text.trim() !== saved.trim();
  return (
    <form
      className={styles.cardStack}
      onSubmit={(event) => {
        event.preventDefault();
        run(
          () => saveSessionNoteAction(sessionId, text),
          () => setSaved(text),
        );
      }}
    >
      <TextAreaField
        label="Your notes"
        hideLabel
        name="own-notes"
        rows={text ? 6 : 3}
        maxLength={SESSION_NOTE_MAX}
        value={text}
        onChange={(event) => setText(event.target.value)}
        placeholder="What you want to remember"
      />
      {error ? (
        <p className={styles.error} role="alert">
          {error}
        </p>
      ) : null}
      <div className={styles.row}>
        <Button type="submit" busy={pending} disabled={!isChanged}>
          Save notes
        </Button>
        <span className={styles.small} role="status">
          {!isChanged && saved ? 'Saved. ' : ''}Only you can read these.
        </span>
      </div>
    </form>
  );
}
