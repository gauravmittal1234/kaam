'use client';

import { useRouter } from 'next/navigation';
import { useId, useState } from 'react';
import { takeBackVouchAction, writeVouchAction } from '@/app/actions/growth';
import { ConfirmButton, Problem, useRun } from '@/components/forms';
import { Button, useToast } from '@/components/ui';
import { LINE_LIMIT, SAW, SAW_KEYS, SAW_MOST, type Saw } from '../vouch-rules';
import { VouchNote } from './VouchNote';
import styles from './vouch.module.css';

interface Written {
  line: string;
  saw: Saw[];
  mayNameCompany: boolean;
  authorName: string | null;
  isRemoved: boolean;
}

/** After a no: one line for the next team. The candidate reads it first and decides. */
export function TeamVouchCard({
  applicationId,
  candidateName,
  companyName,
  kind,
  vouch,
}: {
  applicationId: number;
  candidateName: string;
  companyName: string;
  kind: string;
  /** Null: none yet, and one can be written. */
  vouch: Written | null;
}) {
  const [isOpen, setOpen] = useState(false);
  const [line, setLine] = useState('');
  const [saw, setSaw] = useState<Saw[]>([]);
  const [mayName, setMayName] = useState(false);
  const { run, isPending, problem } = useRun();
  const toast = useToast();
  const router = useRouter();
  const id = useId();

  if (vouch) {
    return (
      <section className={styles.card} aria-label="Your vouch" data-testid="team-vouch">
        <h2>You vouched for them</h2>
        {vouch.isRemoved ? (
          <p>They chose not to keep it, so nobody sees it.</p>
        ) : (
          <>
            <VouchNote
              kind={kind}
              companyName={vouch.mayNameCompany ? companyName : null}
              line={vouch.line}
              saw={vouch.saw}
            />
            <p>
              {vouch.authorName ? `Written by ${vouch.authorName}. ` : ''}
              {candidateName} was told, and decides whether other teams see it.
            </p>
            <ConfirmButton
              label="Take it back"
              title="Take this vouch back?"
              confirmLabel="Take it back"
              onConfirm={() => takeBackVouchAction(applicationId)}
            >
              It goes from every place it shows. Your team can write another one.
            </ConfirmButton>
          </>
        )}
      </section>
    );
  }
  return (
    <section className={styles.card} aria-labelledby={id} data-testid="team-vouch">
      <h2 id={id}>Strong, but not for this role?</h2>
      <p>
        Vouch for {candidateName}. One line from you helps the next team see what you saw. They read
        it first and decide whether it shows.
      </p>
      {isOpen ? (
        <form
          onSubmit={(event) => {
            event.preventDefault();
            void run(
              () => writeVouchAction(applicationId, { line, saw, mayNameCompany: mayName }),
              () => {
                toast('Sent to them to decide');
                router.refresh();
              },
            );
          }}
        >
          <fieldset>
            <legend>What did you see? Up to {SAW_MOST}</legend>
            {SAW_KEYS.map((key) => {
              const isOn = saw.includes(key);
              return (
                <label key={key} data-on={isOn || undefined}>
                  <input
                    type="checkbox"
                    checked={isOn}
                    disabled={!isOn && saw.length >= SAW_MOST}
                    onChange={() =>
                      setSaw(isOn ? saw.filter((each) => each !== key) : [...saw, key])
                    }
                  />
                  {SAW[key]}
                </label>
              );
            })}
          </fieldset>
          <div className={styles.line}>
            <label htmlFor={`${id}-line`}>One line for the next team</label>
            <textarea
              id={`${id}-line`}
              value={line}
              rows={3}
              maxLength={LINE_LIMIT}
              placeholder="What did they do well? Leave out their name."
              onChange={(event) => setLine(event.currentTarget.value)}
            />
            <small>
              {line.length} of {LINE_LIMIT}
            </small>
          </div>
          <label className={styles.tick}>
            <input
              type="checkbox"
              checked={mayName}
              onChange={(event) => setMayName(event.currentTarget.checked)}
            />
            Other teams may see that it came from {companyName}
          </label>
          {line || saw.length > 0 ? (
            <div aria-live="off">
              <p>How another team would read it</p>
              <VouchNote
                kind={kind}
                companyName={mayName ? companyName : null}
                line={line || null}
                saw={saw}
              />
            </div>
          ) : null}
          <Problem>{problem}</Problem>
          <div className={styles.do}>
            <Button type="submit" variant="primary" busy={isPending} disabled={saw.length === 0}>
              Send it to them
            </Button>
            <Button variant="ghost" onClick={() => setOpen(false)}>
              Cancel
            </Button>
          </div>
        </form>
      ) : (
        <Button onClick={() => setOpen(true)}>Vouch for them</Button>
      )}
    </section>
  );
}
