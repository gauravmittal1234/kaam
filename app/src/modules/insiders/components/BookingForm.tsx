'use client';

import { useRouter } from 'next/navigation';
import { useId, useState } from 'react';
import { holdSlotAction } from '@/app/actions/insiders';
import { Button, TextAreaField } from '@/components/ui';
import phone from '@/components/ui/phone.module.css';
import {
  formatPaise,
  HOLD_MINUTES,
  NOTE_MAX,
  type PaymentsMode,
  type Prices,
  SESSION_KINDS,
  testMark,
} from '../constants';
import { FREE_CANCEL_HOURS } from '../policy';
import { formatWhen } from '../schedule';
import styles from './insiders.module.css';
import { useNote } from './Ask';
import { SlotPicker } from './SlotPicker';
import { useRun } from './use-run';

/** Pick a length and a time. The next screen is the session itself, waiting for payment. */
export function BookingForm({
  insiderId,
  slots,
  prices,
  mode,
  asked,
}: {
  insiderId: number;
  mode: PaymentsMode;
  slots: Partial<Record<number, string[]>>;
  prices: Prices;
  /** The time picked on the screen before this one. */
  asked?: { minutes: number; at: string } | null;
}) {
  const router = useRouter();
  const name = useId();
  const kinds = SESSION_KINDS.filter((kind) => slots[kind.minutes]);
  const wanted = asked && slots[asked.minutes] ? asked : null;
  const isGone = asked != null && !slots[asked.minutes]?.includes(asked.at);
  const [minutes, setMinutes] = useState<number>(wanted?.minutes ?? kinds[0]?.minutes ?? 0);
  const [slot, setSlot] = useState<string | null>(wanted && !isGone ? wanted.at : null);
  const [ownNote, setOwnNote] = useState('');
  const { note, setNote } = useNote() ?? { note: ownNote, setNote: setOwnNote };
  const { pending, error, run } = useRun();
  const kind = kinds.find((one) => one.minutes === minutes);
  const freeUntil = slot
    ? new Date(new Date(slot).getTime() - FREE_CANCEL_HOURS * 60 * 60_000)
    : null;
  return (
    <form
      className={styles.booking}
      onSubmit={(event) => {
        event.preventDefault();
        run(
          () => holdSlotAction({ insiderId, minutes, startsAt: slot ?? '', note }),
          ({ sessionId }) => router.push(`/insiders/sessions/${sessionId}`),
        );
      }}
    >
      <fieldset className={styles.group}>
        <legend className="visually-hidden">Length</legend>
        <div className={styles.lengths}>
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
                  {formatPaise(prices[kind.minutes] ?? 0)}
                  {testMark(mode)}
                </small>
              </span>
            </label>
          ))}
        </div>
      </fieldset>
      {isGone && !slot ? (
        <p className={styles.small} role="status">
          That time has gone. Pick another one.
        </p>
      ) : null}
      <SlotPicker slots={slots[minutes] ?? []} value={slot} onChange={setSlot} />
      {slot || note ? (
        <TextAreaField
          label="What do you want to talk about?"
          name="note"
          rows={Math.min(6, Math.max(2, note.split('\n').length))}
          maxLength={NOTE_MAX}
          value={note}
          onChange={(event) => setNote(event.target.value)}
          hint="Optional. The insider reads this before the session."
        />
      ) : null}
      {error ? (
        <p className={styles.error} role="alert">
          {error}
        </p>
      ) : null}
      <p className={styles.small}>
        <span className={styles.refund}>
          {freeUntil
            ? `Cancel before ${formatWhen(freeUntil)} for a full refund.`
            : `Cancel ${FREE_CANCEL_HOURS} hours or more before for a full refund.`}
        </span>{' '}
        {mode === 'live' ? 'You pay on the next screen.' : 'No money is taken.'} The time is kept
        for {HOLD_MINUTES} minutes.
      </p>
      {/* What was picked and what it costs stay in sight, with their own place at the end. */}
      <div className={styles.bookFoot}>
        <p aria-live="polite">
          <strong>{slot ? `${formatWhen(new Date(slot))} IST` : 'Pick a time'}</strong>
          {kind ? (
            <span>
              {kind.minutes} minutes, {formatPaise(prices[kind.minutes] ?? 0)}
              {testMark(mode)}
            </span>
          ) : null}
        </p>
        <Button type="submit" variant="primary" busy={pending} disabled={!slot}>
          Continue<span className={phone.wide}> to payment</span>
        </Button>
      </div>
    </form>
  );
}
