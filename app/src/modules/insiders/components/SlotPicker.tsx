'use client';

import { useId, useState } from 'react';
import { addDays, formatDate, formatTime, indiaDateOf, weekdayOf } from '../schedule';
import styles from './insiders.module.css';

const LETTERS = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];
const monthOf = (date: string) => formatDate(date).split(' ')[2];

/** Whole weeks, Monday first, from the week of the first free day to that of the last. */
function weeksAround(days: string[]): string[] {
  const first = days[0] as string;
  const last = days.at(-1) as string;
  const cells: string[] = [];
  for (
    let date = addDays(first, 1 - weekdayOf(first));
    date <= last || weekdayOf(date) !== 1;
    date = addDays(date, 1)
  ) {
    cells.push(date);
  }
  return cells;
}

const PARTS = [
  ['Morning', 0, 12],
  ['Afternoon', 12, 17],
  ['Evening', 17, 24],
] as const;
/** The hour a clock in India shows. */
const hourOf = (slot: string) => new Date(Date.parse(slot) + 330 * 60_000).getUTCHours();

/** Pick a day on a calendar, then a time. All times are in India. */
export function SlotPicker({
  slots,
  value,
  onChange,
}: {
  slots: string[];
  value: string | null;
  onChange: (slot: string | null) => void;
}) {
  const name = useId();
  const days = [...new Set(slots.map((slot) => indiaDateOf(new Date(slot))))];
  const [picked, setPicked] = useState<string | null>(value ? indiaDateOf(new Date(value)) : null);
  const day = picked && days.includes(picked) ? picked : days[0];
  if (!day) {
    return <p className={styles.small}>No free time in the next four weeks for this length.</p>;
  }
  const times = slots.filter((slot) => indiaDateOf(new Date(slot)) === day);
  return (
    <div className={styles.picker}>
      <fieldset className={styles.group}>
        <legend>Day</legend>
        <div className={styles.calendar}>
          {LETTERS.map((letter) => (
            <span key={letter} className={styles.weekday} aria-hidden="true">
              {letter}
            </span>
          ))}
          {weeksAround(days).map((date, index) => {
            const number = Number(date.slice(8));
            const face = (
              <span>
                {index === 0 || number === 1 ? <small>{monthOf(date)}</small> : null}
                {number}
              </span>
            );
            return days.includes(date) ? (
              <label key={date} className={styles.day}>
                <input
                  type="radio"
                  name={`${name}day`}
                  value={date}
                  aria-label={formatDate(date)}
                  checked={date === day}
                  onChange={() => {
                    setPicked(date);
                    onChange(null);
                  }}
                />
                {face}
              </label>
            ) : (
              <span key={date} className={styles.day} data-taken aria-hidden="true">
                {face}
              </span>
            );
          })}
        </div>
      </fieldset>
      <fieldset className={styles.group}>
        <legend>
          Time <small>{formatDate(day)}, IST</small>
        </legend>
        <div key={day} className={styles.times}>
          {PARTS.map(([part, from, to]) => {
            const here = times.filter((slot) => hourOf(slot) >= from && hourOf(slot) < to);
            return here.length === 0 ? null : (
              <div key={part}>
                <p>{part}</p>
                <div>
                  {here.map((slot) => (
                    <label key={slot} className={styles.chip}>
                      <input
                        type="radio"
                        name={name}
                        value={slot}
                        checked={value === slot}
                        onChange={() => onChange(slot)}
                      />
                      <span>{formatTime(new Date(slot))}</span>
                    </label>
                  ))}
                </div>
              </div>
            );
          })}
        </div>
      </fieldset>
    </div>
  );
}
