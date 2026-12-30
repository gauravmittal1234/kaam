'use client';

import { createContext, useContext, useMemo, useState, type ReactNode } from 'react';
import { sendReplyAction } from '@/app/actions/outreach';
import { Problem, useRun } from '@/components/forms';
import { Avatar, Button, Dialog, Icon } from '@/components/ui';
import { ConnectButton, ConnectPanel } from '@/modules/mailbox/components';
import type { MailStatus, MessageView } from '../types';
import { ReplyBox, useSettled } from './OutreachControls';
import { ComposeActions } from './SendByHand';
import styles from './outreach.module.css';

/** Opens the window that shows the reply as it goes. */
const OpenReply = createContext<() => void>(() => undefined);
export const useOpenReply = () => useContext(OpenReply);

/**
 * The reply as it goes: from where, to whom, and every word of it. Its one main button approves
 * exactly that and sends it, as with a pitch. It stands around the place to write, so that
 * "Review reply" can open it while the place to write gives way to the draft.
 */
export function ReplyWindow({
  pitchId,
  draft,
  mail,
  isDevMailbox,
  notes,
  children,
}: {
  pitchId: number;
  /** What can be read and sent now. Null: nothing is written, or it is on its way. */
  draft: MessageView | null;
  mail: MailStatus;
  /** True when mail goes to the development mailbox and not to a person. */
  isDevMailbox: boolean;
  /** What to know before sending this one: who wrote it, a rule of theirs that it breaks. */
  notes?: ReactNode;
  children: ReactNode;
}) {
  const [isAsked, setAsked] = useState(false);
  /** Named when it opened. What changes behind it has not been read. */
  const [seen, setSeen] = useState<string | null>(null);
  const sending = useRun();
  const { setError } = sending;
  const isOpen = isAsked && draft !== null;
  if (isOpen && seen === null) setSeen(draft.fingerprint);
  const open = useMemo(
    () => () => {
      setSeen(null);
      setAsked(true);
    },
    [],
  );
  const close = () => {
    setAsked(false);
    setSeen(null);
    setError(null);
  };
  const isChanged = draft !== null && seen !== null && seen !== draft.fingerprint;
  const isReady = mail.state === 'ready';
  return (
    <OpenReply.Provider value={open}>
      {children}
      {draft ? (
        <Dialog
          title="Send this reply?"
          isOpen={isOpen}
          isLocked={sending.pending}
          onClose={close}
          actions={
            <>
              {isReady ? (
                <SendReply
                  isDisabled={isChanged || seen === null}
                  isBusy={sending.pending}
                  onSend={() =>
                    sending.run(
                      () => sendReplyAction(draft.id, { fingerprint: seen, from: mail.address }),
                      close,
                    )
                  }
                />
              ) : mail.state === 'off' ? (
                <ComposeActions
                  email={{
                    to: draft.toEmail,
                    cc: draft.ccEmail,
                    subject: draft.subject ?? '',
                    body: draft.body ?? '',
                  }}
                />
              ) : (
                <ConnectButton returnTo={`/messages/${pitchId}`}>
                  {mail.address ? 'Reconnect Gmail' : 'Connect Gmail'}
                </ConnectButton>
              )}
              <Button variant="quiet" data-autofocus disabled={sending.pending} onClick={close}>
                Go back
              </Button>
            </>
          }
        >
          <div className={styles.sheet}>
            {mail.state === 'not_connected' || mail.state === 'needs_reconnect' ? (
              <ConnectPanel returnTo={`/messages/${pitchId}`} address={mail.address} isInSheet />
            ) : null}
            <dl className={styles.envelope} data-testid="reply-envelope">
              <div>
                <dt>To</dt>
                <dd>
                  <span className={styles.someone}>
                    <Avatar name={draft.toName || draft.toEmail} size="sm" />
                    <span>
                      {draft.toName ? <b>{draft.toName}</b> : null}
                      <span>{draft.toEmail}</span>
                    </span>
                  </span>
                </dd>
              </div>
              {draft.ccEmail ? (
                <div>
                  <dt>Copy</dt>
                  <dd>{draft.ccEmail}</dd>
                </div>
              ) : null}
              {isReady ? (
                <div>
                  <dt>From</dt>
                  <dd>
                    {isDevMailbox
                      ? 'The development mailbox. No real person gets it.'
                      : (mail.address ?? 'Your own mailbox')}
                  </dd>
                </div>
              ) : null}
            </dl>
            <div className={styles.replyText} data-testid="reply-as-sent">
              <h3>{draft.subject}</h3>
              <p>{draft.body}</p>
            </div>
            {notes}
            {mail.state === 'off' ? (
              <p className={styles.notice}>
                <Icon name="info" size="sm" />
                <span>This one goes from your own email. Rolish cannot see that you sent it.</span>
              </p>
            ) : null}
          </div>
          {isChanged && !sending.pending && !sending.error ? (
            <p role="alert" className={styles.sheetNote}>
              <Icon name="alert" size="sm" />
              <span>
                This reply changed just now. Go back and read it again before you send it.
              </span>
            </p>
          ) : null}
          <Problem error={sending.error} />
        </Dialog>
      ) : null}
    </OpenReply.Provider>
  );
}

function SendReply({
  isDisabled,
  isBusy,
  onSend,
}: {
  isDisabled: boolean;
  isBusy: boolean;
  onSend: () => void;
}) {
  // For its first moment on the screen it does nothing: a second click meant for the button
  // before it cannot send an email.
  const isSettled = useSettled(true);
  return (
    <Button
      variant="primary"
      busy={isBusy}
      disabled={!isSettled || isDisabled}
      data-testid="send-reply"
      onClick={onSend}
    >
      <Icon name="send" size="sm" />
      Send now
    </Button>
  );
}

/** The place to write. Saving opens the window with what was written. */
export function WriteReply(props: { pitchId: number; canUseAi: boolean }) {
  return <ReplyBox {...props} onSaved={useOpenReply()} />;
}

/** For a draft that is there already. */
export function ReviewReply({ isAgain }: { isAgain: boolean }) {
  const open = useOpenReply();
  return (
    <Button
      variant="primary"
      size="sm"
      aria-haspopup="dialog"
      data-testid="review-reply"
      onClick={open}
    >
      {isAgain ? 'Review and send again' : 'Review and send'}
    </Button>
  );
}
