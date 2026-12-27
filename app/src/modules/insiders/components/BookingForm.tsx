'use client';

import { useRouter } from 'next/navigation';
import { useId, useState } from 'react';
import { holdSlotAction } from '@/app/actions/insiders';
import { Button, TextAreaField } from '@/components/ui';
import {
  formatPaise,
  HOLD_MINUTES,
  NOTE_MAX,
  type PaymentsMode,
  SESSION_KINDS,
  testMark,
} from '../constants';
import styles from './insiders.module.css';
import { SlotPicker } from './SlotPicker';
import { useRun } from './use-run';

/** Pick a length and a time. The next screen is the session itself, waiting for payment. */
export function BookingForm({
  insiderId,
  slots,
  mode,
}: {
  insiderId: number;
  mode: PaymentsMode;
  slots: Partial<Record<number, string[]>>;
}) {
  const router = useRouter();
  const name = useId();
  const kinds = SESSION_KINDS.filter((kind) => slots[kind.minutes]);
  const [minutes, setMinutes] = useState<number>(kinds[0]?.minutes ?? 0);
  const [slot, setSlot] = useState<string | null>(null);
  const [note, setNote] = useState('');
  const { pending, error, run } = useRun();
  return (
    <form
      className={styles.form}
      onSubmit={(event) => {
        event.preventDefault();
        run(
          () => holdSlotAction({ insiderId, minutes, startsAt: slot ?? '', note }),
          ({ sessionId }) => router.push(`/insiders/sessions/${sessionId}`),
        );
      }}
    >
      <fieldset className={styles.group}>
        <legend>Length</legend>
        <div className={styles.chips}>
          {kinds.map((kind) => (
            <label key={kind.minutes} className={styles.chip}>
              <input
                type="radio"
                name={name}
                value={kind.minutes}
                checked={minutes === kind.minutes}
                onChange={() => {
                  setMinutes(kind.minutes);
                  setSlot(null);
                }}
              />
              <span>
                {kind.minutes} minutes
                <small>
                  {formatPaise(kind.pricePaise)}
                  {testMark(mode)}
                </small>
              </span>
            </label>
          ))}
        </div>
      </fieldset>
      <SlotPicker slots={slots[minutes] ?? []} value={slot} onChange={setSlot} />
      <TextAreaField
        label="What do you want to talk about?"
        name="note"
        rows={3}
        maxLength={NOTE_MAX}
        value={note}
        onChange={(event) => setNote(event.target.value)}
        hint="Optional. The insider reads this before the session."
      />
      {error ? (
        <p className={styles.error} role="alert">
          {error}
        </p>
      ) : null}
      <div className={styles.row}>
        <Button type="submit" variant="primary" busy={pending} disabled={!slot}>
          Continue to payment{testMark(mode)}
        </Button>
        <span className={styles.small}>
          {mode === 'live' ? 'You pay on the next screen.' : 'No money is taken.'} The time is kept
          for {HOLD_MINUTES} minutes.
        </span>
      </div>
    </form>
  );
}
