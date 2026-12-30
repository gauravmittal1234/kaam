'use client';

import { useId, useState, type ReactNode } from 'react';
import { discardPitchAction, markSelfSentAction, undoSelfSentAction } from '@/app/actions/outreach';
import { ConfirmButton, Problem, useRun } from '@/components/forms';
import { Button, ButtonLink, Dialog, Field, Fieldset, Icon, Said } from '@/components/ui';
import { shownName } from '@/lib/shown-name';
import { PitchDownloads } from '@/modules/pitch/components/PitchDownloads';
import { SELF_SENT_WAYS } from '@/modules/pitch/schema';
import { SELF_SENT_LABEL, uncheckedText } from '@/modules/pitch/types';
import styles from './outreach.module.css';

/** Which way it went, and when. */
export function SelfSentForm({
  id,
  today,
  unchecked,
  error,
  onSubmit,
}: {
  id: string;
  today: string;
  unchecked: string | null;
  error: string | null;
  onSubmit: (values: { via: string; on: string }) => void;
}) {
  const [via, setVia] = useState('');
  const [on, setOn] = useState(today);
  return (
    <form
      id={id}
      className={styles.selfSent}
      data-testid="self-sent-form"
      onSubmit={(event) => {
        event.preventDefault();
        onSubmit({ via, on });
      }}
    >
      {unchecked ? (
        <p className={styles.notice} data-testid="self-sent-unchecked">
          <Icon name="alert" size="sm" />
          <span>{unchecked} You can still mark it as sent.</span>
        </p>
      ) : null}
      <Fieldset className={styles.ways}>
        <legend>How did you send it?</legend>
        <div>
          {SELF_SENT_WAYS.map((way) => (
            <label key={way}>
              <input
                type="radio"
                name="via"
                value={way}
                required
                checked={via === way}
                onChange={() => setVia(way)}
              />
              {SELF_SENT_LABEL[way]}
            </label>
          ))}
        </div>
      </Fieldset>
      <Field
        name="on"
        label="When?"
        type="date"
        value={on}
        max={today}
        required
        onChange={(event) => setOn(event.target.value)}
      />
      <p>
        Rolish sends nothing, plans no follow-ups and cannot see replies to it. The pitch is then
        kept as it is now.
      </p>
      <Problem error={error} />
    </form>
  );
}

/** Asked in a dialog: the pitch behind it stays as it is until they say so. */
function SelfSentDialog({
  pitchId,
  today,
  unchecked,
}: {
  pitchId: number;
  today: string;
  unchecked: string | null;
}) {
  const { pending, error, run, setError } = useRun();
  const id = useId();
  const [isOpen, setIsOpen] = useState(false);
  const close = () => {
    setIsOpen(false);
    setError(null);
  };
  return (
    <>
      <Button variant="quiet" aria-haspopup="dialog" onClick={() => setIsOpen(true)}>
        <Icon name="send" size="sm" />I sent it myself
      </Button>
      <Dialog
        title="You sent it yourself"
        isOpen={isOpen}
        isLocked={pending}
        onClose={close}
        actions={
          <>
            <Button type="submit" form={id} variant="primary" busy={pending}>
              Mark as sent
            </Button>
            <Button variant="quiet" disabled={pending} onClick={close}>
              Go back
            </Button>
          </>
        }
      >
        <SelfSentForm
          id={id}
          today={today}
          unchecked={unchecked}
          error={error}
          onSubmit={(values) => run(() => markSelfSentAction(pitchId, values), close)}
        />
      </Dialog>
    </>
  );
}

/**
 * The way on with no address to write to: the words are copied, the company's own page opens, and
 * once they say that they applied it is recorded like any pitch they sent themselves. Rolish
 * sends nothing and fills in nothing there.
 */
export function ApplyOnTheirPage({
  pitchId,
  companyName,
  url,
  text,
  today,
  notChecked,
  flagged,
}: {
  pitchId: number;
  companyName: string;
  /** Their page for this job. */
  url: string;
  /** What is copied: the subject and the email as they are saved now. */
  text: string;
  /** The day in India, YYYY-MM-DD. */
  today: string;
  /** Sentences not checked, and claims not backed. */
  notChecked: number;
  flagged: number;
}) {
  const unchecked = uncheckedText(notChecked, flagged);
  const { pending, error, run, setError } = useRun();
  const [isOpen, setIsOpen] = useState(false);
  const [isCopied, setIsCopied] = useState<boolean | null>(null);
  const copy = () =>
    // Missing where the page is not served securely.
    (navigator.clipboard?.writeText(text) ?? Promise.reject(new Error('no clipboard'))).then(
      () => setIsCopied(true),
      () => setIsCopied(false),
    );
  const close = () => {
    setIsOpen(false);
    setError(null);
  };
  return (
    <>
      <ButtonLink
        href={url}
        target="_blank"
        rel="noopener noreferrer"
        prefetch={false}
        variant="primary"
        data-testid="apply-on-page"
        onClick={() => {
          void copy();
          setIsOpen(true);
        }}
      >
        <span>
          Apply<Said> on their page with this pitch</Said>
        </span>
        <Icon name="external" size="sm" />
        <span className="visually-hidden"> (copies it and opens a new tab)</span>
      </ButtonLink>
      <Dialog
        title={`Apply on ${shownName(companyName)}’s page`}
        isOpen={isOpen}
        isLocked={pending}
        onClose={close}
        actions={
          <>
            <Button
              variant="primary"
              busy={pending}
              onClick={() =>
                run(() => markSelfSentAction(pitchId, { via: 'company_page', on: today }), close)
              }
            >
              I have applied
            </Button>
            <Button variant="quiet" disabled={pending} onClick={close}>
              Not yet
            </Button>
          </>
        }
      >
        <div className={styles.onPage} data-testid="apply-on-page-steps">
          <p role="status">
            {isCopied === false
              ? 'Their page is open in a new tab. Your browser did not allow copying, so copy the email from your pitch.'
              : 'Their page is open in a new tab, and your email is copied. Paste it where they ask for a message or a cover letter.'}
          </p>
          <PitchDownloads pitchId={pitchId} />
          {unchecked ? (
            <p className={styles.notice}>
              <Icon name="alert" size="sm" />
              <span>{unchecked}</span>
            </p>
          ) : null}
          <p>
            Come back when it is done, and it moves to your applications as sent by you today.
            Rolish sends nothing itself.
          </p>
          <Problem error={error} />
        </div>
      </Dialog>
    </>
  );
}

/** For a pitch that has not gone: say that it went another way, or throw it away. */
export function OwnWayCard({
  children,
  pitchId,
  canMark,
  today,
  notChecked,
  flagged,
}: {
  /** Other ways on, before these. */
  children?: ReactNode;
  pitchId: number;
  /** False while there is nothing written to send. */
  canMark: boolean;
  /** The day in India, YYYY-MM-DD. */
  today: string;
  notChecked: number;
  flagged: number;
}) {
  return (
    <div className={styles.ownWay} data-testid="own-way" data-alone={canMark ? undefined : ''}>
      {children}
      {canMark ? (
        <SelfSentDialog
          pitchId={pitchId}
          today={today}
          unchecked={uncheckedText(notChecked, flagged)}
        />
      ) : null}
      <ConfirmButton
        variant="ghost"
        size="md"
        label={
          <>
            <Icon name="trash" size="sm" />
            Discard this pitch
          </>
        }
        title="Discard this pitch?"
        question="It leaves your applications and you cannot get it back. You can start a new one for this job."
        confirmLabel="Discard it"
        keepLabel="Keep it"
        isDestructive
        action={() => discardPitchAction(pitchId)}
      />
    </div>
  );
}

export function UndoSelfSent({ pitchId, hasPitch }: { pitchId: number; hasPitch: boolean }) {
  return (
    <ConfirmButton
      variant="ghost"
      label={hasPitch ? 'I have not sent it' : 'I did not apply'}
      question={
        hasPitch
          ? 'Take back that you sent this pitch? It goes back to how it was before.'
          : 'Take back that you applied? The job stays saved.'
      }
      confirmLabel="Take it back"
      action={() => undoSelfSentAction(pitchId)}
    />
  );
}
