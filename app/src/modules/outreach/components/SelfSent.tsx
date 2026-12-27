'use client';

import { useState } from 'react';
import { discardPitchAction, markSelfSentAction, undoSelfSentAction } from '@/app/actions/outreach';
import { ConfirmButton, Problem, useRun } from '@/components/forms';
import { Button, Card, CardHeader, Field, Icon, SelectField } from '@/components/ui';
import { SELF_SENT_WAYS } from '@/modules/pitch/schema';
import { SELF_SENT_LABEL } from '@/modules/pitch/types';
import styles from './outreach.module.css';

/** What still stands between the words and a checked pitch, in one sentence. Null: nothing. */
function uncheckedText(notChecked: number, flagged: number): string | null {
  const parts = [
    notChecked > 0
      ? `${notChecked} ${notChecked === 1 ? 'sentence' : 'sentences'} not checked`
      : '',
    flagged > 0 ? `${flagged} ${flagged === 1 ? 'claim' : 'claims'} not backed` : '',
  ].filter(Boolean);
  return parts.length > 0 ? `This pitch has ${parts.join(' and ')}.` : null;
}

function SelfSentForm({ pitchId, today }: { pitchId: number; today: string }) {
  const { pending, error, run } = useRun();
  const [via, setVia] = useState('');
  const [on, setOn] = useState(today);
  return (
    <form
      className={styles.editorBody}
      data-testid="self-sent-form"
      onSubmit={(event) => {
        event.preventDefault();
        run(() => markSelfSentAction(pitchId, { via, on }));
      }}
    >
      <SelectField
        name="via"
        label="How did you send it?"
        value={via}
        required
        onChange={(event) => setVia(event.target.value)}
      >
        <option value="" disabled>
          Choose one
        </option>
        {SELF_SENT_WAYS.map((way) => (
          <option key={way} value={way}>
            {SELF_SENT_LABEL[way]}
          </option>
        ))}
      </SelectField>
      <Field
        name="on"
        label="When?"
        type="date"
        value={on}
        max={today}
        required
        onChange={(event) => setOn(event.target.value)}
      />
      <p className={styles.small}>
        Rolish sends nothing, plans no follow-ups and cannot see replies to it. The pitch is then
        kept as it is now.
      </p>
      <Problem error={error} />
      <div className={styles.row}>
        <Button type="submit" size="sm" busy={pending}>
          Mark as sent
        </Button>
      </div>
    </form>
  );
}

/** For a pitch that has not gone: say that it went another way, or throw it away. */
export function OwnWayCard({
  pitchId,
  canMark,
  today,
  notChecked,
  flagged,
}: {
  pitchId: number;
  /** False while there is nothing written to send. */
  canMark: boolean;
  /** The day in India, YYYY-MM-DD. */
  today: string;
  notChecked: number;
  flagged: number;
}) {
  const unchecked = uncheckedText(notChecked, flagged);
  const discard = (
    <ConfirmButton
      variant="ghost"
      label={
        <>
          <Icon name="trash" size="sm" />
          Discard this pitch
        </>
      }
      question="Discard this pitch? It leaves your applications and you cannot get it back. You can start a new one for this job."
      confirmLabel="Discard it"
      keepLabel="Keep it"
      isDestructive
      action={() => discardPitchAction(pitchId)}
    />
  );
  // Nothing written yet: throwing it away is all there is, and no reason for a card.
  if (!canMark)
    return (
      <div className={styles.discard} data-testid="own-way">
        {discard}
      </div>
    );
  return (
    <Card data-testid="own-way">
      <CardHeader
        title="Sent it yourself?"
        subtitle="On the company’s page, LinkedIn, WhatsApp or from your own email. Mark it here to keep track of it."
      />
      <div className={styles.ownWay}>
        <details className={styles.editor}>
          <summary>I sent it myself</summary>
          {unchecked ? (
            <p className={styles.notice} data-testid="self-sent-unchecked">
              <Icon name="alert" size="sm" />
              <span>{unchecked} You can still mark it as sent.</span>
            </p>
          ) : null}
          <SelfSentForm pitchId={pitchId} today={today} />
        </details>
        <div className={styles.discard}>{discard}</div>
      </div>
    </Card>
  );
}

export function UndoSelfSent({ pitchId }: { pitchId: number }) {
  return (
    <ConfirmButton
      variant="ghost"
      label="I have not sent it"
      question="Take back that you sent this pitch? It goes back to how it was before."
      confirmLabel="Take it back"
      action={() => undoSelfSentAction(pitchId)}
    />
  );
}
