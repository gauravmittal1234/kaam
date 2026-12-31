'use client';

import { useState } from 'react';
import { makeNoteAction, saveWordsAction } from '@/app/actions/apply';
import { Problem, useRun } from '@/components/forms';
import { Button, Card, CardBody, CardHeader, TextAreaField, useToast } from '@/components/ui';
import { NOTE_MAX, WHY_TYPED_MAX } from '../types';
import { CopyButton } from './CopyButton';
import styles from './apply.module.css';

/** The two things that are written anew for each job. The note only when somebody wants one. */
export function WordsForJob({
  roleId,
  why,
  note,
  isLocked,
}: {
  roleId: number;
  why: string;
  note: string;
  /** In line or on its way: nothing changes under it. */
  isLocked: boolean;
}) {
  const { pending, error, run } = useRun();
  return (
    <Card data-edge>
      <CardHeader
        title="Your words"
        actions={
          note || isLocked ? null : (
            <Button
              size="sm"
              variant="tonal"
              busy={pending}
              onClick={() => run(() => makeNoteAction(roleId))}
            >
              Add a cover note
            </Button>
          )
        }
      />
      <CardBody className={styles.form}>
        <Words
          key={`w${why}`}
          roleId={roleId}
          name="why"
          label="Why this role"
          kept={why}
          max={WHY_TYPED_MAX}
          isLocked={isLocked}
        />
        {note ? (
          <Words
            key={`n${note}`}
            roleId={roleId}
            name="note"
            label="Cover note"
            kept={note}
            max={NOTE_MAX}
            isLocked={isLocked}
          />
        ) : null}
        <Problem error={error} />
      </CardBody>
    </Card>
  );
}

function Words({
  roleId,
  name,
  label,
  kept,
  max,
  isLocked,
}: {
  roleId: number;
  name: 'why' | 'note';
  label: string;
  kept: string;
  max: number;
  isLocked: boolean;
}) {
  const toast = useToast();
  const [text, setText] = useState(kept);
  const { pending, error, run } = useRun();
  const isChanged = text !== kept;
  return (
    <div className={styles.words}>
      <TextAreaField
        label={label}
        name={name}
        rows={name === 'why' ? 3 : 8}
        maxLength={max}
        value={text}
        readOnly={isLocked}
        onChange={(event) => setText(event.target.value)}
      />
      <Problem error={error} />
      <div className={styles.acts}>
        {isChanged ? (
          <Button
            size="sm"
            variant="primary"
            busy={pending}
            onClick={() =>
              run(
                () => saveWordsAction(roleId, { [name]: text }),
                () => toast('Saved.'),
              )
            }
          >
            Save
          </Button>
        ) : text ? (
          <CopyButton text={text} what={label} />
        ) : null}
      </div>
    </div>
  );
}
