'use client';

import { useState } from 'react';
import { Button, TextAreaField } from '@/components/ui';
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
    <div className={styles.composer} data-testid="connection-note">
      <div className={styles.row} role="group" aria-label="What the note asks for">
        <Button
          size="sm"
          variant={kind === 'advice' ? 'primary' : 'quiet'}
          aria-pressed={kind === 'advice'}
          onClick={() => choose('advice')}
        >
          Ask for advice
        </Button>
        <Button
          size="sm"
          variant={kind === 'referral' ? 'primary' : 'quiet'}
          aria-pressed={kind === 'referral'}
          onClick={() => choose('referral')}
        >
          Ask for a referral
        </Button>
      </div>
      <TextAreaField
        name={`note-${target.id}`}
        label={`Your note to ${target.firstName}`}
        rows={5}
        maxLength={1500}
        value={text}
        onChange={(event) => setText(event.target.value)}
        hint="Change any of it. Rolish sends nothing: you paste and send it on LinkedIn."
      />
      <div className={styles.row}>
        <Button
          size="sm"
          onClick={copyAndOpen}
          disabled={!text.trim()}
          data-testid="copy-open-linkedin"
        >
          Copy message and open LinkedIn
        </Button>
      </div>
      <p role="status" className={styles.small} hidden={!note}>
        {note}
      </p>
    </div>
  );
}
