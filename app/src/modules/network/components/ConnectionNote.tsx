'use client';

import { useState } from 'react';
import { Button, Icon, Segmented, TextAreaField } from '@/components/ui';
import { safeLinkedInUrl } from '../linkedin';
import { connectionMessage, forwardMessage } from '../message';
import styles from './network.module.css';

/** What a note is about. `forward` is the part to pass on, written by `forwardBlock`. */
export interface NoteRole {
  title: string;
  companyName: string;
  forward?: string;
}
type NoteKind = 'forward' | 'advice' | 'referral';

export interface NoteTarget {
  id: number;
  firstName: string;
  profileUrl: string | null;
}

/**
 * A note the candidate sends on LinkedIn themselves. Rolish drafts it, copies it and opens
 * the connection's profile in a new tab; it sends nothing and never signs in to LinkedIn.
 * The profile is opened only when its address is an https linkedin.com profile.
 */
export function ConnectionNote({
  target,
  role,
  onOpened,
}: {
  target: NoteTarget;
  role?: NoteRole | null;
  onOpened?: () => void;
}) {
  const write = (as: NoteKind) =>
    as === 'forward' && role?.forward
      ? forwardMessage(target.firstName, role.forward)
      : connectionMessage({
          firstName: target.firstName,
          role,
          kind: as === 'referral' ? 'referral' : 'advice',
        });
  const [kind, setKind] = useState<NoteKind>(role?.forward ? 'forward' : 'advice');
  const [text, setText] = useState(() => write(kind));
  const [note, setNote] = useState<string | null>(null);
  const url = safeLinkedInUrl(target.profileUrl);

  const choose = (next: NoteKind) => {
    setKind(next);
    setText(write(next));
    setNote(null);
  };

  const copyAndOpen = async () => {
    let copied = true;
    try {
      await navigator.clipboard.writeText(text);
    } catch {
      copied = false;
    }
    if (url) {
      window.open(url, '_blank', 'noopener,noreferrer');
      // `keepalive`: the candidate is leaving for LinkedIn, and this must still arrive.
      void fetch(`/api/network/connections/${target.id}/opened`, {
        method: 'POST',
        keepalive: true,
      })
        .then((response) => (response.ok ? onOpened?.() : undefined))
        .catch(() => undefined);
    }
    setNote(
      [
        copied
          ? 'Message copied.'
          : 'Could not copy automatically. Select the message above and copy it.',
        url
          ? 'Their LinkedIn profile opened in a new tab. Paste the message there and send it yourself.'
          : 'Paste it wherever you talk to them.',
      ].join(' '),
    );
  };
  const openWhatsApp = () => {
    // No number: WhatsApp asks whom to send it to. The text goes to WhatsApp alone.
    window.open(`https://wa.me/?text=${encodeURIComponent(text)}`, '_blank', 'noopener,noreferrer');
    setNote(
      'WhatsApp opened with the message filled in. You choose the chat and press send there.',
    );
  };

  return (
    <div className={styles.note} data-testid="connection-note">
      <Segmented
        label="What the note asks for"
        options={[
          ...(role?.forward ? [{ value: 'forward' as const, label: 'A note to pass on' }] : []),
          { value: 'advice', label: 'Ask for advice' },
          { value: 'referral', label: 'Ask for a referral' },
        ]}
        current={kind}
        onChange={choose}
      />
      <TextAreaField
        name={`note-${target.id}`}
        label={`Your note to ${target.firstName}`}
        rows={kind === 'forward' ? 12 : 6}
        maxLength={2500}
        hint={
          kind === 'forward'
            ? 'The reasons are lines from the posting and from your profile. Change anything you like.'
            : undefined
        }
        value={text}
        onChange={(event) => setText(event.target.value)}
      />
      <div className={styles.noteFoot}>
        <Button
          variant="primary"
          onClick={copyAndOpen}
          disabled={!text.trim()}
          data-testid="copy-open-linkedin"
        >
          {url ? 'Copy message and open LinkedIn' : 'Copy message'}
          <Icon name={url ? 'external' : 'copy'} size="sm" />
        </Button>
        <Button onClick={openWhatsApp} disabled={!text.trim()} data-testid="note-whatsapp">
          Open WhatsApp
          <Icon name="external" size="sm" />
        </Button>
        <span className={styles.small}>Rolish sends nothing. You press send.</span>
      </div>
      <p role="status" className={styles.noteDone} hidden={!note}>
        {note}
      </p>
    </div>
  );
}
