'use client';

import { useRouter } from 'next/navigation';
import { useEffect, useState, useTransition } from 'react';
import {
  createPairingCodeAction,
  deleteNotesAction,
  draftThankYouAction,
  removeBrowserAction,
  retrySummaryAction,
} from '@/app/actions/notetaker';
import { Button, TextAreaField } from '@/components/ui';
import styles from './notetaker.module.css';

type Result<T = object> = ({ ok: true } & T) | { ok: false; error: string };

/** Run a server action, keep its error to show. `after` decides where to go when it worked. */
function useRun() {
  const [pending, start] = useTransition();
  const [error, setError] = useState<string | null>(null);
  const run = <T extends object>(
    action: () => Promise<Result<T>>,
    after: (result: { ok: true } & T) => void,
  ) => {
    setError(null);
    start(async () => {
      try {
        const result = await action();
        if (result.ok) after(result);
        else setError(result.error);
      } catch {
        setError('That did not reach Rolish. Check your connection and try again.');
      }
    });
  };
  return { pending, error, run };
}

const Problem = ({ error }: { error: string | null }) =>
  error ? (
    <p className={styles.error} role="alert">
      {error}
    </p>
  ) : null;

/** Read the screen again every few seconds while something is on its way. */
export function AutoRefresh({ seconds = 3 }: { seconds?: number }) {
  const router = useRouter();
  useEffect(() => {
    const timer = setInterval(() => router.refresh(), seconds * 1000);
    return () => clearInterval(timer);
  }, [router, seconds]);
  return null;
}

const clock = new Intl.DateTimeFormat('en-IN', {
  hour: 'numeric',
  minute: '2-digit',
  hour12: true,
});

/**
 * Shows a code on request. The newest connected browser says when it has been used. The side
 * panel's page gives its own actions here: the two extensions have separate codes.
 */
export function PairingCode({
  newestBrowserId,
  action = createPairingCodeAction,
}: {
  newestBrowserId: number;
  action?: typeof createPairingCodeAction;
}) {
  const { pending, error, run } = useRun();
  const [shown, setShown] = useState<{ code: string; until: Date; newest: number } | null>(null);
  const [isCopied, setCopied] = useState(false);
  const isUsed = shown !== null && newestBrowserId > shown.newest;
  const ask = () =>
    run(action, ({ code, expiresAt }) => {
      setShown({ code, until: new Date(expiresAt), newest: newestBrowserId });
      setCopied(false);
    });
  const copy = (code: string) =>
    navigator.clipboard.writeText(code).then(
      () => setCopied(true),
      () => setCopied(false),
    );
  return (
    <div className={styles.codeBox} aria-live="polite" data-shown={(shown && !isUsed) || undefined}>
      {shown && !isUsed ? (
        <>
          <p className={styles.code} data-testid="pairing-code">
            {shown.code}
          </p>
          <p className={styles.small}>
            Works once, until {clock.format(shown.until)}. Use it only in the Rolish extension.
          </p>
          <AutoRefresh />
        </>
      ) : null}
      {isUsed ? (
        <p className={styles.done}>That browser is connected. It is listed below.</p>
      ) : null}
      <Problem error={error} />
      <div className={styles.row}>
        {shown && !isUsed ? (
          <Button variant="primary" onClick={() => void copy(shown.code)}>
            {isCopied ? 'Copied' : 'Copy the code'}
          </Button>
        ) : null}
        <Button variant={shown ? 'outline' : 'primary'} busy={pending} onClick={ask}>
          {shown ? 'Get a new code' : 'Get a code'}
        </Button>
      </div>
    </div>
  );
}

/** Asks once more before something that cannot be taken back. */
function Confirmed({
  label,
  question,
  confirm,
  action,
  after,
}: {
  label: string;
  question: string;
  confirm: string;
  action: () => Promise<Result>;
  after: () => void;
}) {
  const [isOpen, setOpen] = useState(false);
  const { pending, error, run } = useRun();
  if (!isOpen) {
    return (
      <div>
        <Button variant="quiet" size="sm" onClick={() => setOpen(true)}>
          {label}
        </Button>
      </div>
    );
  }
  return (
    <div className={styles.panel}>
      <p>{question}</p>
      <Problem error={error} />
      <div className={styles.row}>
        <Button busy={pending} onClick={() => run(action, after)}>
          {confirm}
        </Button>
        <Button variant="ghost" disabled={pending} onClick={() => setOpen(false)}>
          Keep it
        </Button>
      </div>
    </div>
  );
}

export function RemoveBrowserButton({
  browserId,
  action = removeBrowserAction,
  effect = 'send recordings to Rolish',
}: {
  browserId: number;
  action?: typeof removeBrowserAction;
  /** What the browser can no longer do. */
  effect?: string;
}) {
  const router = useRouter();
  return (
    <Confirmed
      label="Remove"
      question={`Remove this browser? It can no longer ${effect} until you connect it again.`}
      confirm="Yes, remove it"
      action={() => action(browserId)}
      after={() => router.refresh()}
    />
  );
}

export function DeleteNotesButton({ sessionId }: { sessionId: number }) {
  const router = useRouter();
  return (
    <Confirmed
      label="Delete this recording"
      question="Delete the transcript, the notes and any audio that is left? This cannot be undone. Two things stay: a thank-you note you have already put into a reply stays in Messages, and Rolish keeps a record, with nothing of what was said, that you made and deleted a recording and, for up to 31 days, how much audio you used."
      confirm="Yes, delete everything"
      action={() => deleteNotesAction(sessionId)}
      after={() => router.replace('/notetaker')}
    />
  );
}

export function RetryNotesButton({ sessionId }: { sessionId: number }) {
  const router = useRouter();
  const { pending, error, run } = useRun();
  return (
    <>
      <Problem error={error} />
      <div>
        <Button
          busy={pending}
          onClick={() =>
            run(
              () => retrySummaryAction(sessionId),
              () => router.refresh(),
            )
          }
        >
          Try the notes again
        </Button>
      </div>
    </>
  );
}

/** The thank-you note. It can be copied, or put in the reply draft; nothing here sends it. */
export function ThankYou({
  sessionId,
  text,
  canDraftReply,
}: {
  sessionId: number;
  text: string;
  canDraftReply: boolean;
}) {
  const router = useRouter();
  const { pending, error, run } = useRun();
  const [value, setValue] = useState(text);
  const [copied, setCopied] = useState<'yes' | 'no' | null>(null);
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(value);
      setCopied('yes');
    } catch {
      setCopied('no');
    }
  };
  return (
    <div className={styles.form}>
      <TextAreaField
        name="thankYou"
        label="Thank-you note"
        rows={7}
        maxLength={2000}
        value={value}
        onChange={(event) => {
          setValue(event.target.value);
          setCopied(null);
        }}
      />
      <Problem error={error} />
      <div className={styles.row}>
        {canDraftReply ? (
          <Button
            variant="primary"
            busy={pending}
            onClick={() =>
              run(
                () => draftThankYouAction(sessionId, value),
                ({ pitchId }) => router.push(`/messages/${pitchId}`),
              )
            }
          >
            Use as my reply draft
          </Button>
        ) : null}
        <Button variant="quiet" onClick={() => void copy()}>
          Copy the note
        </Button>
        <span className={styles.small} role="status">
          {copied === 'yes' ? 'Copied.' : null}
          {copied === 'no' ? 'Your browser did not allow copying. Select the text instead.' : null}
        </span>
      </div>
    </div>
  );
}
