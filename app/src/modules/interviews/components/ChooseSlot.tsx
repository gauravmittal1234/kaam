'use client';

import { useState } from 'react';
import { acceptSlotAction } from '@/app/actions/interviews';
import { Problem, useRun } from '@/components/forms';
import { SuccessMark } from '@/components/ui';
import styles from './choose.module.css';

export interface SlotChoice {
  id: number;
  /** The whole moment in words, for the name of the button. */
  text: string;
  time: string;
  isPast: boolean;
  /** Another interview of theirs at the same time. */
  clash: string | null;
}
export interface SlotDay {
  day: string;
  weekday: string;
  date: string;
  month: string;
  slots: SlotChoice[];
  /** Their other interviews that day: "4:00 pm, Orchard Labs". */
  busy: string[];
}

/** The times on offer, on the days they fall. Accepting is one press: it can still be moved after. */
export function ChooseSlot({ interviewId, days }: { interviewId: number; days: SlotDay[] }) {
  const { pending, error, run } = useRun();
  const [chosen, setChosen] = useState<number | null>(null);
  return (
    <>
      <ol className={styles.days} data-testid="slots" data-of={days.length}>
        {days.map((day) => (
          <li key={day.day} data-empty={day.slots.length === 0 || undefined}>
            <p className={styles.day}>
              <span>{day.weekday}</span>
              <b>{day.date}</b>
              <span>{day.month}</span>
            </p>
            <div className={styles.times}>
              {day.slots.map((slot) => {
                const isGoing = pending && chosen === slot.id;
                return (
                  <button
                    key={slot.id}
                    type="button"
                    className={styles.slot}
                    aria-label={slot.isPast ? `${slot.text}, passed` : `Accept ${slot.text}`}
                    aria-describedby={slot.clash ? `clash-${slot.id}` : undefined}
                    aria-busy={isGoing}
                    disabled={slot.isPast || pending}
                    onClick={() => {
                      setChosen(slot.id);
                      run(() => acceptSlotAction(interviewId, slot.id));
                    }}
                  >
                    <strong>{slot.time}</strong>
                    <em>{slot.isPast ? 'Passed' : isGoing ? 'Accepting' : 'Accept'}</em>
                    {slot.clash ? (
                      <span id={`clash-${slot.id}`} className={styles.clash}>
                        Clashes with {slot.clash}
                      </span>
                    ) : null}
                  </button>
                );
              })}
              {day.busy.map((busy) => (
                <p key={busy} className={styles.busy}>
                  {busy}
                </p>
              ))}
            </div>
          </li>
        ))}
      </ol>
      <Problem error={error} />
    </>
  );
}

/** For the moment a time has just been accepted on this screen, and only then. */
export function JustBooked({ isBooked, when }: { isBooked: boolean; when: string | null }) {
  const [wasBooked] = useState(isBooked);
  if (wasBooked || !isBooked) return null;
  return (
    <p className={styles.booked} role="status">
      <SuccessMark />
      <span>
        <b>{when ?? 'You are booked'}</b>
        You are booked, and the hiring team is told.
      </span>
    </p>
  );
}
