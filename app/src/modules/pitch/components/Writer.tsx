'use client';

import { useRouter } from 'next/navigation';
import { useState, useTransition, type ReactNode } from 'react';
import { setWriterChoiceAction, startPitchAction } from '@/app/actions/pitches';
import { Problem, reach, useRun } from '@/components/forms';
import { ActionBar, Button, Card, useToast, Said, Short, Wide } from '@/components/ui';
import type { Writer } from '../schema';
import styles from './own.module.css';

/** Who writes a draft: Rolish, or the person's own AI. The same choice on a job and in settings. */
function WriterFields({
  legend,
  value,
  onChange,
  rolishOff,
  rolishNote,
  ownNote,
  isBusy,
  isFolded,
}: {
  legend: string;
  value: Writer;
  onChange: (writer: Writer) => void;
  /** Why Rolish cannot write it now. Null: it can. */
  rolishOff?: string | null;
  /** Under Rolish, such as how many drafts are left. */
  rolishNote?: ReactNode;
  /** Under their own AI: whether it uses up what they have. */
  ownNote: string | null;
  isBusy?: boolean;
  /** On a phone the one that is not chosen is a single row, and opens when it is. */
  isFolded?: boolean;
}) {
  const options = [
    {
      writer: 'rolish',
      name: 'Rolish',
      text: rolishOff ?? (
        <>
          <Wide>You wait a</Wide>
          <Short>A</Short> few minutes<Wide>, then read it.</Wide>
        </>
      ),
      note: rolishOff ? null : rolishNote,
    },
    {
      writer: 'own_ai',
      name: 'My own AI',
      text: (
        <>
          Claude, ChatGPT, Gemini or another
          <Wide>. We give it a brief, it writes, and we check what comes back.</Wide>
        </>
      ),
      note: ownNote,
    },
  ] as const;
  return (
    <fieldset
      className={styles.writers}
      aria-busy={isBusy || undefined}
      data-folded={isFolded || undefined}
    >
      <legend>{legend}</legend>
      {options.map(({ writer, name, text, note }) => (
        <label key={writer} className={styles.writer}>
          <input
            type="radio"
            name="writer"
            value={writer}
            checked={value === writer}
            disabled={isBusy || (writer === 'rolish' && Boolean(rolishOff))}
            onChange={() => onChange(writer)}
          />
          <span>
            <b>{name}</b>
            <span className={styles.writerText}>{text}</span>
            {note ? <span className={styles.writerNote}>{note}</span> : null}
          </span>
        </label>
      ))}
    </fieldset>
  );
}

/** The first step: who writes it, where it goes, and the button that writes it, always in reach. */
export function StartWriting({
  roleId,
  chosen,
  rolishOff,
  rolishNote,
  ownNote,
  isWaiting,
  children,
  ...rest
}: {
  roleId: number;
  /** What they chose in their settings. */
  chosen: Writer;
  rolishOff: string | null;
  rolishNote?: ReactNode;
  ownNote: string | null;
  /** It cannot go out today, only be written. */
  isWaiting?: boolean;
  /** Under the choice: who it goes to. */
  children?: ReactNode;
  'data-testid'?: string;
}) {
  const router = useRouter();
  const toast = useToast();
  const [pending, start] = useTransition();
  const [writer, setWriter] = useState<Writer>(rolishOff ? 'own_ai' : chosen);
  return (
    <>
      <Card data-edge data-testid={rest['data-testid']}>
        <div className={styles.choice}>
          <WriterFields
            legend="Who writes it"
            value={writer}
            onChange={setWriter}
            rolishOff={rolishOff}
            rolishNote={rolishNote}
            ownNote={ownNote}
            isBusy={pending}
            isFolded
          />
        </div>
        {children}
      </Card>
      <ActionBar
        note={
          <>
            {isWaiting ? <Wide>It waits here until then. </Wide> : null}
            <Said>Nothing is sent until you have read it.</Said>
            <Short>You read it before it goes.</Short>
          </>
        }
      >
        <Button
          variant="primary"
          busy={pending}
          onClick={() =>
            start(async () => {
              const result = await reach(() => startPitchAction(roleId, writer));
              if (!result.ok) toast(result.error);
              else router.replace(`/pitches/${result.pitchId}`);
            })
          }
        >
          {writer === 'own_ai' ? (
            <span>
              Get it ready<Said> for my AI</Said>
            </span>
          ) : (
            <span>
              Write<Said> my</Said> pitch
            </span>
          )}
        </Button>
      </ActionBar>
    </>
  );
}

/** The setting: for every new draft, until it is changed. A single job can still differ. */
export function WriterSetting({
  chosen,
  rolishOff,
  ownNote,
}: {
  chosen: Writer;
  rolishOff: string | null;
  ownNote: string | null;
}) {
  const { pending, error, run } = useRun();
  const toast = useToast();
  // Shows the choice at once; goes back to what is saved if the server refuses it.
  const [writer, setWriter] = useState(chosen);
  return (
    <div data-testid="writer-setting">
      <WriterFields
        legend="Who writes your drafts"
        value={writer}
        rolishOff={rolishOff}
        ownNote={ownNote}
        isBusy={pending}
        onChange={(next) => {
          setWriter(next);
          run(
            async () => {
              const result = await reach(() => setWriterChoiceAction(next));
              if (!result.ok) setWriter(chosen);
              return result;
            },
            () =>
              toast(
                next === 'own_ai'
                  ? 'Your own AI writes from now on.'
                  : 'Rolish writes from now on.',
              ),
          );
        }}
      />
      <Problem error={error} />
    </div>
  );
}
