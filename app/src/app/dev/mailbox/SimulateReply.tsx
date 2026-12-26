'use client';

import { useRouter } from 'next/navigation';
import { useState, useTransition } from 'react';
import { simulateReplyAction } from '@/app/actions/dev';
import { Button, SelectField, TextAreaField } from '@/components/ui';
import styles from './Mailbox.module.css';

const KINDS = [
  { value: 'reply', label: 'A reply from the person' },
  { value: 'auto_reply', label: 'An automatic (out-of-office) reply' },
  { value: 'bounce', label: 'A bounce: the address did not work' },
] as const;

/** Development only: pretend the person this message went to has answered. */
export function SimulateReply({ sentId }: { sentId: number }) {
  const router = useRouter();
  const [pending, start] = useTransition();
  const [kind, setKind] = useState<string>('reply');
  const [body, setBody] = useState('Thanks for writing. Could we talk next week?');
  const [note, setNote] = useState<string | null>(null);
  return (
    <details className={styles.simulate}>
      <summary data-testid="simulate-open">Simulate a reply</summary>
      <form
        className={styles.simulateForm}
        onSubmit={(event) => {
          event.preventDefault();
          setNote(null);
          start(async () => {
            const result = await simulateReplyAction(sentId, { kind, body });
            setNote(
              result.ok ? 'Reply added. The app will pick it up in a few seconds.' : result.error,
            );
            if (result.ok) router.refresh();
          });
        }}
      >
        <SelectField
          name={`kind-${sentId}`}
          label="Kind"
          value={kind}
          onChange={(event) => setKind(event.target.value)}
        >
          {KINDS.map((item) => (
            <option key={item.value} value={item.value}>
              {item.label}
            </option>
          ))}
        </SelectField>
        <TextAreaField
          name={`body-${sentId}`}
          label="Reply text"
          rows={3}
          value={body}
          maxLength={4000}
          onChange={(event) => setBody(event.target.value)}
        />
        <div>
          <Button type="submit" size="sm" busy={pending} data-testid="simulate-send">
            Add this reply
          </Button>
        </div>
        <p role="status" className="xs mute" hidden={!note} data-testid="simulate-note">
          {note}
        </p>
      </form>
    </details>
  );
}
