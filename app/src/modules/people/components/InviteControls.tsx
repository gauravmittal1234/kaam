'use client';

import { useRouter } from 'next/navigation';
import { useEffect, useState } from 'react';
import {
  invitePersonAction,
  markOwnInvitationSeenAction,
  markTeamInvitationSeenAction,
  sendInvitedMessageAction,
  sendTeamMessageAction,
  withdrawInvitationAction,
} from '@/app/actions/people';
import { ConfirmButton, Problem, reach, useRun } from '@/components/forms';
import { useKeptText } from '@/components/forms/unsaved';
import { BackAgain } from '@/components/forms/UnsavedNote';
import { Button, Composer, Dialog, Icon, TextAreaField, useToast } from '@/components/ui';
import { shownName } from '@/lib/shown-name';
import { INVITES_PER_DAY, MESSAGE_LIMIT, NOTE_LIMIT, NOTE_SHORTEST } from '../types';
import styles from './people.module.css';

const STARTERS = ['You would own ', 'We are asking you because ', 'In the first months you would '];

/** A short note about one real role. They read it with the company's name; the team gets no name. */
export function InviteButton({
  roleId,
  personKey,
  title,
  roleTitle,
  companyName,
  left,
}: {
  roleId: number;
  personKey: string;
  /** What the team sees them as: "Senior Product Manager". */
  title: string;
  roleTitle: string;
  companyName: string;
  /** Invitations the whole team may still send today. */
  left: number;
}) {
  const router = useRouter();
  const toast = useToast();
  const [isOpen, setOpen] = useState(false);
  const [note, setNote] = useState('');
  const { pending, error, run, setError } = useRun();
  const missing = NOTE_SHORTEST - note.trim().length;
  if (left === 0) {
    return (
      <p className={styles.limit}>
        Your team has sent {INVITES_PER_DAY} invitations in the last 24 hours, which is the limit.
      </p>
    );
  }
  return (
    <>
      <Button
        variant="primary"
        aria-haspopup="dialog"
        data-testid="invite-open"
        onClick={() => setOpen(true)}
      >
        Invite to talk
      </Button>
      <Dialog
        title="Invite them to talk"
        isOpen={isOpen}
        isLocked={pending}
        onClose={() => {
          setOpen(false);
          setError(null);
        }}
        actions={
          <>
            <Button
              variant="primary"
              busy={pending}
              disabled={missing > 0}
              data-testid="invite-send"
              onClick={() =>
                run(
                  () => invitePersonAction(roleId, personKey, note),
                  ({ invitationId }) => {
                    toast('Invitation sent. We email you when they answer.');
                    router.push(`/hiring/people/invitations?open=${invitationId}`);
                  },
                )
              }
            >
              Send invitation
            </Button>
            <Button variant="quiet" disabled={pending} onClick={() => setOpen(false)}>
              Cancel
            </Button>
          </>
        }
      >
        <div className={styles.invite}>
          <dl>
            <div>
              <dt>To</dt>
              <dd>{title}, whose name you do not see</dd>
            </div>
            <div>
              <dt>For</dt>
              <dd>{roleTitle}</dd>
            </div>
          </dl>
          <TextAreaField
            label="Your note"
            name="note"
            data-autofocus
            rows={6}
            maxLength={NOTE_LIMIT}
            placeholder="Why them, and why this role?"
            value={note}
            onChange={(event) => {
              setNote(event.target.value);
              setError(null);
            }}
            hint={
              missing > 0
                ? note.trim()
                  ? `${missing} more characters. Two honest sentences are enough.`
                  : 'Say why them. Two honest sentences are enough.'
                : 'Please leave out links, phone numbers and requests to move elsewhere.'
            }
          />
          <div className={styles.starters} role="group" aria-label="Start a line with">
            {STARTERS.filter((starter) => !note.includes(starter.trim())).map((starter) => (
              <button
                key={starter}
                type="button"
                onClick={(event) => {
                  setNote(`${note.trimEnd()}${note.trim() ? '\n' : ''}${starter}`);
                  event.currentTarget
                    .closest('dialog')
                    ?.querySelector<HTMLTextAreaElement>('textarea')
                    ?.focus();
                }}
              >
                <Icon name="plus" size="sm" />
                {starter.trim()}…
              </button>
            ))}
          </div>
          <p className={styles.small}>
            They read your name, {shownName(companyName)}, the role and this note. If they say yes
            you see their name and can write to each other. {left} of {INVITES_PER_DAY} invitations
            left today.
          </p>
          <Problem error={error} />
        </div>
      </Dialog>
    </>
  );
}

export function WithdrawButton({ invitationId }: { invitationId: number }) {
  return (
    <ConfirmButton
      label="Take it back"
      title="Take this invitation back?"
      question="They no longer see it. It still counts towards today’s invitations."
      confirmLabel="Take it back"
      action={() => withdrawInvitationAction(invitationId)}
    />
  );
}

/** The answer box of a conversation that a yes opened. */
export function InvitationReply({
  invitationId,
  side,
  otherName,
}: {
  invitationId: number;
  side: 'hiring' | 'candidate';
  otherName: string;
}) {
  const { text, setText, clear, backFrom } = useKeptText(`invitation-message:${invitationId}`);
  const { pending, error, run, setError } = useRun();
  const send = side === 'hiring' ? sendTeamMessageAction : sendInvitedMessageAction;
  return (
    <Composer
      label={`Write to ${otherName}`}
      testId="invitation-reply"
      note={
        <BackAgain when={backFrom} onDrop={clear}>
          {side === 'hiring'
            ? 'Your team sees this conversation too.'
            : `The hiring team at ${otherName} reads it.`}
        </BackAgain>
      }
      value={text}
      onChange={(typed) => {
        setText(typed);
        setError(null);
      }}
      limit={MESSAGE_LIMIT}
      isBusy={pending}
      error={error}
      onSend={() => run(() => send(invitationId, text), clear)}
    />
  );
}

export function InvitationSeen({
  invitationId,
  side,
}: {
  invitationId: number;
  side: 'hiring' | 'candidate';
}) {
  const router = useRouter();
  useEffect(() => {
    let live = true;
    const mark = side === 'hiring' ? markTeamInvitationSeenAction : markOwnInvitationSeenAction;
    void reach(() => mark(invitationId)).then((result) => {
      if (live && result.ok) router.refresh();
    });
    return () => {
      live = false;
    };
  }, [invitationId, side, router]);
  return null;
}
