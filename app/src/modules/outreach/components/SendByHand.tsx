'use client';

import { useState } from 'react';
import { markSelfSentAction } from '@/app/actions/outreach';
import { Problem, useRun } from '@/components/forms';
import { Button, ButtonLink, Dialog, Icon, useToast } from '@/components/ui';
import { PitchDownloads } from '@/modules/pitch/components/PitchDownloads';
import { UnopenedNote, useWorkspace } from '@/modules/pitch/components/Workspace';
import { gmailLink, mailtoLink, type ComposeEmail } from '../compose-link';
import { Row, Someone, type SendTo } from './Envelope';
import styles from './outreach.module.css';

const wholeText = ({ subject, body }: ComposeEmail) => [subject, body].filter(Boolean).join('\n\n');

/**
 * While Rolish sends nothing itself: the email opens written in their own Gmail or email app, or
 * is copied. What is too long for a link can only be copied.
 */
export function ComposeActions({
  email,
  onOpened,
}: {
  email: ComposeEmail;
  /** They have it in their own email now. */
  onOpened?: () => void;
}) {
  const toast = useToast();
  const gmail = gmailLink(email);
  const other = mailtoLink(email);
  const copy = () =>
    // Missing where the page is not served securely.
    (
      navigator.clipboard?.writeText(wholeText(email)) ?? Promise.reject(new Error('no clipboard'))
    ).then(
      () => {
        toast('Copied. Paste it into a new email.');
        onOpened?.();
      },
      () => toast('Your browser did not allow copying. Select the email and copy it.'),
    );
  return (
    <>
      {gmail ? (
        <ButtonLink
          href={gmail}
          target="_blank"
          rel="noopener noreferrer"
          prefetch={false}
          variant="primary"
          data-testid="open-in-gmail"
          onClick={onOpened}
        >
          Open in Gmail
          <Icon name="external" size="sm" />
          <span className="visually-hidden"> (opens a new tab)</span>
        </ButtonLink>
      ) : null}
      <Button variant={gmail ? 'outline' : 'primary'} onClick={copy}>
        <Icon name="copy" size="sm" />
        Copy
      </Button>
      {other ? (
        <a href={other} className={styles.otherApp} onClick={onOpened}>
          Another email app
        </a>
      ) : null}
    </>
  );
}

/** "Send to …" while Rolish sends nothing: it goes from their own email, and they say when it has. */
export function SendByHand({
  pitchId,
  to,
  cc,
  email,
  today,
  unchecked,
  isSecond,
  isChecking,
}: {
  pitchId: number;
  to: SendTo;
  cc: SendTo | null;
  /** The email as it is saved now. */
  email: { subject: string; body: string };
  /** The day in India, YYYY-MM-DD. */
  today: string;
  unchecked: string | null;
  isSecond?: boolean;
  isChecking?: boolean;
}) {
  const [isOpen, setIsOpen] = useState(false);
  const [isOut, setIsOut] = useState(false);
  const { pending, error, run, setError } = useRun();
  const isEditing = useWorkspace().editing.length > 0;
  const close = () => {
    setIsOpen(false);
    setIsOut(false);
    setError(null);
  };
  return (
    <div className={styles.sendAct}>
      <Button
        variant={isSecond ? 'outline' : 'primary'}
        aria-haspopup="dialog"
        disabled={isEditing || isChecking}
        data-testid="send-to"
        onClick={() => setIsOpen(true)}
      >
        <span>
          {isSecond ? 'Email' : 'Send to'} {to.name}
        </span>
      </Button>
      {isEditing ? <p className={styles.small}>Save or drop your edit first.</p> : null}
      <Dialog
        title={isOut ? 'Did you send it?' : 'Send it from your email'}
        isOpen={isOpen}
        isLocked={pending}
        onClose={close}
        actions={
          isOut ? (
            <>
              <Button
                variant="primary"
                busy={pending}
                data-testid="sent-by-hand"
                onClick={() =>
                  run(() => markSelfSentAction(pitchId, { via: 'own_email', on: today }), close)
                }
              >
                Yes, I sent it
              </Button>
              <Button variant="quiet" disabled={pending} onClick={() => setIsOut(false)}>
                Not yet
              </Button>
            </>
          ) : (
            <ComposeActions
              email={{ to: to.email, cc: cc?.email, ...email }}
              onOpened={() => setIsOut(true)}
            />
          )
        }
      >
        <div className={styles.onPage} data-testid="send-by-hand">
          {isOut ? (
            <p role="status">
              Attach both files before you send. Then come back here, so that it moves to your
              applications.
            </p>
          ) : (
            <dl className={styles.envelope} data-testid="send-envelope">
              <Row label="To">
                <Someone who={to} />
              </Row>
              {cc ? (
                <Row label="Copy">
                  <Someone who={cc} />
                </Row>
              ) : null}
            </dl>
          )}
          <div className={styles.attach}>
            <h3>Attach these two</h3>
            <PitchDownloads pitchId={pitchId} />
          </div>
          {isOut ? null : <UnopenedNote onOpen={close} unchecked={unchecked} />}
          <Problem error={error} />
        </div>
      </Dialog>
    </div>
  );
}
