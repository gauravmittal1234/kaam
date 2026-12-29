'use client';

import { useEffect, useState, type ReactNode } from 'react';
import { sendPitchAction } from '@/app/actions/outreach';
import { Problem, useRun } from '@/components/forms';
import { ShareFacts, useShareFacts, type ShareStart } from '@/components/forms/ShareFacts';
import { Avatar, Badge, Button, Dialog, Icon, type IconName } from '@/components/ui';
import { ConnectButton, ConnectPanel } from '@/modules/mailbox/components';
import { UnopenedNote, useWorkspace } from '@/modules/pitch/components/Workspace';
import { OUTREACH_SENDS_PER_DAY, type MailStatus } from '../types';
import { useSettled } from './OutreachControls';
import styles from './outreach.module.css';

export interface SendTo {
  name: string;
  email: string;
  isUnverified: boolean;
}

export interface SendButtonProps {
  pitchId: number;
  to: SendTo;
  cc: SendTo | null;
  mail: MailStatus;
  /** True when mail goes to the development mailbox and not to a person. */
  isDevMailbox: boolean;
  /** Names exactly the words and people on the screen. Nothing else is approved or sent. */
  fingerprint: string;
  /** Who else is written to if nobody answers, from the plan that decides it. Null: nobody. */
  followUps: string | null;
  /** "2 sentences not checked", where there are any. */
  unchecked: string | null;
  hasVoiceIntro: boolean;
  /** Said here when the pitch also goes to the hiring team on Rolish. Without it, it does not. */
  rolishNotice?: ReactNode;
  /** With that notice: what they may tell that team besides, and where the ticks start. */
  share?: { companyName: string; start: ShareStart } | null;
  /** Applying on Rolish is the main button; this is the other way. */
  isSecond?: boolean;
  isChecking?: boolean;
}

/**
 * "Send to …": one press opens what is about to happen, the second does it. That second press
 * is the approval, for exactly what is named here, and the send. Where Gmail is not connected,
 * connecting it stands in the same place, and comes back to it.
 */
export function SendButton(props: SendButtonProps) {
  const { pitchId, to, isSecond, isChecking, mail, fingerprint } = props;
  const [isOpen, setIsOpen] = useState(false);
  // Named when this opened. What changes behind it has not been read.
  const [seen, setSeen] = useState(fingerprint);
  const isEditing = useWorkspace().editing.length > 0;
  const sending = useRun();
  const { setError } = sending;
  // Back from connecting Gmail: on where they were.
  useEffect(() => {
    if (window.location.hash !== '#send') return;
    const timer = setTimeout(() => {
      // Once only: a reload later must not open it again.
      window.history.replaceState(null, '', window.location.pathname + window.location.search);
      setIsOpen(true);
    });
    return () => clearTimeout(timer);
  }, []);
  const share = useShareFacts(props.share?.start ?? NO_SHARE);
  const isChanged = seen !== fingerprint;
  const close = () => {
    setIsOpen(false);
    setError(null);
  };
  return (
    <div className={styles.sendAct}>
      <Button
        variant={isSecond ? 'outline' : 'primary'}
        aria-haspopup="dialog"
        disabled={isEditing || isChecking}
        data-testid="send-to"
        onClick={() => {
          setSeen(fingerprint);
          setIsOpen(true);
        }}
      >
        <span>
          {isSecond ? 'Email' : 'Send to'} {to.name}
        </span>
      </Button>
      {isEditing ? <p className={styles.small}>Save or drop your edit first.</p> : null}
      <Dialog
        title="Send this pitch?"
        isOpen={isOpen}
        isLocked={sending.pending}
        onClose={close}
        actions={
          <>
            {mail.state === 'ready' ? (
              <SendNow
                {...props}
                fingerprint={seen}
                isChanged={isChanged}
                sending={sending}
                facts={share}
                onSent={close}
              />
            ) : mail.state === 'off' ? null : (
              <ConnectButton returnTo={`/pitches/${pitchId}`}>
                {mail.address ? 'Reconnect Gmail' : 'Connect Gmail'}
              </ConnectButton>
            )}
            <Button variant="quiet" data-autofocus disabled={sending.pending} onClick={close}>
              Go back
            </Button>
          </>
        }
      >
        <Sheet {...props} facts={share} onLeave={close} />
        {isChanged && !sending.pending && !sending.error ? (
          <p role="alert" className={styles.sheetNote}>
            <Icon name="alert" size="sm" />
            <span>This pitch changed just now. Go back and read it again before you send it.</span>
          </p>
        ) : null}
        <Problem error={sending.error} />
      </Dialog>
    </div>
  );
}

const NO_SHARE: ShareStart = {
  isNoticeOn: false,
  noticeDays: null,
  isCityOn: false,
  city: '',
  isMoveOn: false,
};

function SendNow({
  pitchId,
  fingerprint,
  mail,
  rolishNotice,
  isChanged,
  sending,
  facts,
  onSent,
}: SendButtonProps & {
  facts: ReturnType<typeof useShareFacts>;
  isChanged: boolean;
  sending: ReturnType<typeof useRun>;
  onSent: () => void;
}) {
  // For its first moment on the screen it does nothing: a second click meant for the button
  // before it cannot send an email.
  const isSettled = useSettled(true);
  return (
    <Button
      variant="primary"
      busy={sending.pending}
      disabled={!isSettled || isChanged}
      data-testid="send-pitch"
      onClick={() => {
        if (rolishNotice && facts.problem) {
          sending.setError(facts.problem);
          return;
        }
        sending.run(
          () =>
            sendPitchAction(pitchId, {
              fingerprint,
              from: mail.address,
              isRolishNoticeShown: Boolean(rolishNotice),
              shared: rolishNotice ? facts.facts : undefined,
              isSourcesNoticeShown: true,
            }),
          onSent,
        );
      }}
    >
      <Icon name="send" size="sm" />
      Send now
    </Button>
  );
}

function Sheet({
  pitchId,
  to,
  cc,
  mail,
  isDevMailbox,
  followUps,
  unchecked,
  hasVoiceIntro,
  rolishNotice,
  share,
  facts,
  onLeave,
}: SendButtonProps & { facts: ReturnType<typeof useShareFacts>; onLeave: () => void }) {
  // First the mailbox. The rest is said when they are back, with Send now under it.
  if (mail.state === 'not_connected' || mail.state === 'needs_reconnect') {
    return (
      <div className={styles.sheet} data-testid="mail-state">
        <ConnectPanel returnTo={`/pitches/${pitchId}`} address={mail.address} isInSheet />
      </div>
    );
  }
  return (
    <div className={styles.sheet}>
      <dl className={styles.envelope} data-testid="send-envelope">
        <Row label="To">
          <Someone who={to} />
        </Row>
        {cc ? (
          <Row label="Copy">
            <Someone who={cc} />
          </Row>
        ) : null}
        {mail.state === 'ready' ? (
          <Row label="From">
            {isDevMailbox
              ? 'The development mailbox. No real person gets it.'
              : (mail.address ?? 'Your own mailbox')}
          </Row>
        ) : null}
        {followUps ? (
          <Row label="Later">
            <span data-testid="send-follow-ups">{followUps}</span>
          </Row>
        ) : null}
      </dl>
      {/* At most two notes: what to look at again, and who else sees it. */}
      <UnopenedNote onOpen={onLeave} unchecked={unchecked} />
      {rolishNotice}
      {rolishNotice && share && mail.state === 'ready' ? (
        <ShareFacts share={facts} companyName={share.companyName} />
      ) : null}
      {mail.state === 'off' ? (
        <p className={styles.notice} data-testid="mail-state">
          <Icon name="info" size="sm" />
          <span>Sending is switched off right now. Your pitch is kept as it is.</span>
        </p>
      ) : null}
      {mail.state === 'ready' ? (
        <details className={styles.with} data-testid="sent-with">
          <summary>
            What gets sent with it
            <Icon name="down" size="sm" />
          </summary>
          <ul className={styles.facts}>
            <Fact icon="file">The case study and the resume, attached as PDF files.</Fact>
            <Fact icon="link">
              One line under your text: “The case study is also online:” and a link to a page with
              the case study, where its facts about the company were read
              {hasVoiceIntro ? ', your voice intro' : ''}, and nothing else about you. You can turn
              the page off at any time.
            </Fact>
            <Fact icon="eye">
              No tracking image. We count visits to the page only, never who opened the email.
            </Fact>
            <Fact icon="clock">
              You can send up to {OUTREACH_SENDS_PER_DAY} messages in 24 hours.
            </Fact>
          </ul>
        </details>
      ) : null}
    </div>
  );
}

const Row = ({ label, children }: { label: string; children: ReactNode }) => (
  <div>
    <dt>{label}</dt>
    <dd>{children}</dd>
  </div>
);

const Someone = ({ who }: { who: SendTo }) => (
  <span className={styles.someone}>
    <Avatar name={who.name} size="sm" />
    <span>
      <b>{who.name}</b>
      <span>{who.email}</span>
    </span>
    {who.isUnverified ? <Badge tone="amber">Not verified</Badge> : null}
  </span>
);

const Fact = ({ icon, children }: { icon: IconName; children: ReactNode }) => (
  <li>
    <Icon name={icon} size="sm" />
    <span>{children}</span>
  </li>
);
