'use client';

import { useRef, useState, type KeyboardEvent } from 'react';
import { Button, Icon } from '@/components/ui';
import { writeNearDay } from '@/lib/india-time';
import { clashesWith, type TeamBusy } from '../types';
import {
  addDays,
  addMinutes,
  clockWords,
  dayParts,
  daysFrom,
  mondayOf,
  spanOfDays,
  STEP_MINUTES,
  TIMES,
} from '../week';
import styles from './plan.module.css';

/** A day with fewer free times than this is not the one to open on. */
const ENOUGH_TIMES = 6;

const KIND = { booked: 'Booked', offered: 'Time offered' } as const;

const MOVES: Record<string, [days: number, times: number]> = {
  ArrowLeft: [-1, 0],
  ArrowRight: [1, 0],
  ArrowUp: [0, -1],
  ArrowDown: [0, 1],
};

/**
 * A week of half hours to press. The keyboard moves through it with the arrow keys, so it is
 * one stop on the way through the form. On a phone one day shows at a time.
 */
export function WeekPicker({
  earliest,
  latest,
  chosen,
  minutes,
  isFull,
  busy = [],
  onToggle,
}: {
  /** The first and last minute that can be offered, as the clock in India. */
  earliest: string;
  latest: string;
  /** "2026-12-28T10:30" for each time on offer. */
  chosen: string[];
  /** How long the interview takes: how tall a chosen time is drawn. */
  minutes: number;
  /** No more can be added; the chosen ones can still be taken off. */
  isFull: boolean;
  /** What the team has booked or on offer to others. It can still be pressed. */
  busy?: TeamBusy[];
  onToggle: (time: string) => void;
}) {
  const isOpen = (at: string) => at >= earliest && at <= latest;
  const firstOpen = (() => {
    const first = daysFrom(earliest.slice(0, 10), 7).flatMap((day) => {
      const open = TIMES.filter((each) => isOpen(`${day}T${each}`));
      return open[0] ? [{ at: `${day}T${open[0]}`, count: open.length }] : [];
    });
    // Late in the day little of it is left: the next one is where people look.
    return (first.find(({ count }) => count >= ENOUGH_TIMES) ?? first[0])?.at ?? earliest;
  })();
  const [monday, setMonday] = useState(() => mondayOf(firstOpen.slice(0, 10)));
  /** Where the keyboard is, and on a phone the day that shows. */
  const [at, setAt] = useState(firstOpen);
  const grid = useRef<HTMLDivElement>(null);
  const days = daysFrom(monday, 7);
  const shownDay = at.slice(0, 10);
  const inWeek = clashesWith(monday, addDays(monday, 7), busy);

  const toWeek = (next: string) => {
    setMonday(next);
    for (const day of daysFrom(next, 7)) {
      const time = isOpen(`${day}T${at.slice(11)}`)
        ? at.slice(11)
        : TIMES.find((each) => isOpen(`${day}T${each}`));
      if (time) {
        setAt(`${day}T${time}`);
        return;
      }
    }
  };
  const move = (event: KeyboardEvent, day: string, time: string) => {
    const step = MOVES[event.key];
    if (!step) return;
    event.preventDefault();
    const nextTime = TIMES[TIMES.indexOf(time) + step[1]];
    const nextDay = addDays(day, step[0]);
    const next = `${nextDay}T${nextTime}`;
    if (!nextTime || !isOpen(next)) return;
    if (!days.includes(nextDay)) setMonday(mondayOf(nextDay));
    setAt(next);
    requestAnimationFrame(() =>
      grid.current?.querySelector<HTMLElement>(`[data-at="${next}"]`)?.focus(),
    );
  };

  return (
    <div className={styles.calendar}>
      <div className={styles.week}>
        <p aria-live="polite">{spanOfDays(monday, addDays(monday, 6))}</p>
        {inWeek.length > 0 ? (
          <ul className={styles.legend} aria-hidden="true">
            {(['booked', 'offered'] as const)
              .filter((kind) => inWeek.some((each) => each.kind === kind))
              .map((kind) => (
                <li key={kind} data-busy={kind}>
                  {kind === 'booked' ? 'Booked' : 'Time offered'}
                </li>
              ))}
          </ul>
        ) : null}
        <Button
          iconOnly
          size="sm"
          variant="ghost"
          aria-label="Earlier week"
          title="Earlier week"
          disabled={monday <= earliest.slice(0, 10)}
          onClick={() => toWeek(addDays(monday, -7))}
        >
          <Icon name="back" size="sm" />
        </Button>
        <Button
          iconOnly
          size="sm"
          variant="ghost"
          aria-label="Later week"
          title="Later week"
          disabled={addDays(monday, 7) > latest.slice(0, 10)}
          onClick={() => toWeek(addDays(monday, 7))}
        >
          <Icon name="next" size="sm" />
        </Button>
      </div>
      <div className={styles.dayTabs} role="group" aria-label="Day">
        {days.map((day) => {
          const { weekday, date } = dayParts(day);
          const time = TIMES.find((each) => isOpen(`${day}T${each}`));
          return (
            <button
              key={day}
              type="button"
              aria-pressed={day === shownDay}
              aria-label={writeNearDay(day)}
              disabled={!time}
              data-has={chosen.some((each) => each.startsWith(day)) || undefined}
              onClick={() => setAt(`${day}T${time}`)}
            >
              <span>{weekday}</span>
              <b>{date}</b>
            </button>
          );
        })}
      </div>
      <div className={styles.grid} ref={grid} role="group" aria-label="Times, India time">
        <ol className={styles.hours} aria-hidden="true">
          {TIMES.filter((time) => time.endsWith(':00')).map((time) => (
            <li key={time}>{clockWords(time).replace(':00', '')}</li>
          ))}
        </ol>
        {days.map((day) => {
          const { weekday, date } = dayParts(day);
          return (
            <div key={day} className={styles.day} data-shown={day === shownDay || undefined}>
              <p className={styles.dayName} aria-hidden="true">
                {weekday} <b>{date}</b>
              </p>
              {TIMES.map((time) => {
                const value = `${day}T${time}`;
                const isChosen = chosen.includes(value);
                const taken = clashesWith(value, addMinutes(value, STEP_MINUTES), inWeek);
                // A booked one says more than one that is only on offer.
                const first = taken.find((each) => each.kind === 'booked') ?? taken[0];
                const said = taken.map(
                  (each) =>
                    `${each.kind === 'booked' ? 'booked with' : 'offered to'} ${each.candidateName}`,
                );
                return (
                  <button
                    key={time}
                    type="button"
                    className={styles.cell}
                    data-at={value}
                    data-minutes={isChosen ? minutes : undefined}
                    aria-pressed={isChosen}
                    aria-label={[`${writeNearDay(day)}, ${clockWords(time)}`, ...said].join(', ')}
                    data-busy={first?.kind}
                    disabled={!isOpen(value)}
                    aria-disabled={(isFull && !isChosen) || undefined}
                    tabIndex={value === at ? 0 : -1}
                    onKeyDown={(event) => move(event, day, time)}
                    onClick={() => {
                      setAt(value);
                      if (isChosen || !isFull) onToggle(value);
                    }}
                  >
                    <span>{clockWords(time)}</span>
                    {first ? (
                      <i aria-hidden="true" data-starts={first.from >= value || undefined}>
                        <b>{first.candidateName.split(' ')[0]}</b>
                        <small>{KIND[first.kind]}</small>
                      </i>
                    ) : null}
                  </button>
                );
              })}
            </div>
          );
        })}
      </div>
    </div>
  );
}
