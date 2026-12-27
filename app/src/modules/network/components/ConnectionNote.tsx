'use client';

import { useState } from 'react';
import { Button, Icon, Segmented, TextAreaField } from '@/components/ui';
import { safeLinkedInUrl } from '../linkedin';
import { connectionMessage } from '../message';
import styles from './network.module.css';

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
  role?: { title: string; companyName: string } | null;
  onOpened?: () => void;
}) {
  const [kind, setKind] = useState<'advice' | 'referral'>('advice');
  const [text, setText] = useState(() =>
    connectionMessage({ firstName: target.firstName, role, kind: 'advice' }),
  );
  const [note, setNote] = useState<string | null>(null);
  const url = safeLinkedInUrl(target.profileUrl);

  const choose = (next: 'advice' | 'referral') => {
    setKind(next);
    setText(connectionMessage({ firstName: target.firstName, role, kind: next }));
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
          : 'Your file has no LinkedIn address for this person, so nothing was opened. Find them on LinkedIn and paste the message there.',
      ].join(' '),
    );
  };

  return (
    <div className={styles.note} data-testid="connection-note">
      <Segmented
        label="What the note asks for"
        options={[
          { value: 'advice', label: 'Ask for advice' },
          { value: 'referral', label: 'Ask for a referral' },
        ]}
        current={kind}
        onChange={choose}
      />
      <TextAreaField
        name={`note-${target.id}`}
        label={`Your note to ${target.firstName}`}
        rows={6}
        maxLength={1500}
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
          Copy message and open LinkedIn
          <Icon name="external" size="sm" />
        </Button>
        <span className={styles.small}>Rolish sends nothing. You paste it and press send.</span>
      </div>
      <p role="status" className={styles.noteDone} hidden={!note}>
        {note}
      </p>
    </div>
  );
}
