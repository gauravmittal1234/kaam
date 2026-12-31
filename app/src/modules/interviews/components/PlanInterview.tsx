'use client';

import { useId, useRef, useState, useSyncExternalStore, type FormEvent } from 'react';
import { proposeInterviewAction, proposeNewTimesAction } from '@/app/actions/interviews';
import { Problem, useRun } from '@/components/forms';
import { Button, Dialog, Field, Fieldset, Icon, Popover, useToast } from '@/components/ui';
import { OFFER_TIMES, openDeskPart } from '@/lib/desk-part';
import { writeNearDay } from '@/lib/india-time';
import { clashesWith, durationText, MAX_DAYS_AHEAD, MAX_SLOTS, type TeamBusy } from '../types';
import { addDays, addMinutes, clockWords, dayParts } from '../week';
import { DetailFields, EMPTY, valuesFrom, type InterviewFormValues } from './DetailFields';
import styles from './plan.module.css';
import { WeekPicker } from './WeekPicker';

type Target = { applicationId: number } | { interviewId: number };

interface Times {
  target: Target;
  candidateName: string;
  /** What the team has booked or on offer, this interview aside. */
  busy: TeamBusy[];
  /** What the candidate wrote when they asked for other times. Empty: they gave no reason. */
  asked?: string | null;
  /** The first minute that can be chosen, as the clock in India. */
  earliest: string;
  initial?: InterviewFormValues;
}

/** Offer times: for a new interview, or in place of the ones on offer or booked. */
export function ProposeTimes({
  label,
  variant = 'outline',
  size = 'sm',
  block,
  ...times
}: Times & {
  label: string;
  variant?: 'outline' | 'primary';
  size?: 'sm' | 'md';
  block?: boolean;
}) {
  const [isOpen, setIsOpen] = useState(false);
  return (
    <>
      <Button
        size={size}
        block={block}
        variant={variant}
        aria-haspopup="dialog"
        onClick={() => setIsOpen(true)}
      >
        {label}
      </Button>
      <TimesDialog {...times} isOpen={isOpen} onClose={() => setIsOpen(false)} />
    </>
  );
}

const onHash = (changed: () => void) => {
  window.addEventListener('hashchange', changed);
  return () => window.removeEventListener('hashchange', changed);
};

/**
 * The same form, open as soon as the page is, for whoever pressed "Offer times" somewhere else.
 * Closed, the address names the interviews only, so going back or loading again does not ask twice.
 */
export function TimesOnArrival(times: Times) {
  const isAsked = useSyncExternalStore(
    onHash,
    () => window.location.hash === `#${OFFER_TIMES}`,
    () => false,
  );
  const place = useRef<HTMLSpanElement>(null);
  return (
    <>
      <span ref={place} hidden />
      <TimesDialog
        {...times}
        isOpen={isAsked}
        onClose={() => {
          window.history.replaceState(window.history.state, '', '#interviews');
          // The browser says nothing when an address is replaced, and this waits to hear it.
          window.dispatchEvent(new HashChangeEvent('hashchange'));
          // No button opened it, so the keyboard goes to the part of the page it belongs to.
          const part = place.current?.closest('[role="tabpanel"]')?.getAttribute('aria-labelledby');
          requestAnimationFrame(() => part && document.getElementById(part)?.focus());
        }}
      />
    </>
  );
}

function TimesDialog({
  target,
  earliest,
  initial,
  candidateName,
  busy,
  asked,
  isOpen,
  onClose,
}: Times & { isOpen: boolean; onClose: () => void }) {
  const { pending, error, run, setError } = useRun();
  const formId = useId();
  const toast = useToast();
  const close = () => {
    onClose();
    setError(null);
  };
  return (
    <Dialog
      size="wide"
      title={
        'applicationId' in target
          ? `Offer times to ${candidateName}`
          : `Offer other times to ${candidateName}`
      }
      isOpen={isOpen}
      onClose={close}
      isLocked={pending}
      actions={
        <>
          <Button type="submit" form={formId} variant="primary" busy={pending}>
            Send times to the candidate
          </Button>
          <Button variant="quiet" disabled={pending} onClick={close}>
            Cancel
          </Button>
          <Problem error={error} />
        </>
      }
    >
      {asked === undefined || asked === null ? null : (
        <p className={styles.asked} data-testid="asked-times">
          <Icon name="clock" size="sm" />
          <span>
            {asked ? (
              <>
                {candidateName} asked for: <b>“{asked}”</b>
              </>
            ) : (
              `${candidateName} asked for other times and did not say which.`
            )}
          </span>
        </p>
      )}
      <PlanForm
        id={formId}
        busy={busy}
        earliest={earliest}
        initial={initial}
        onSend={(input) =>
          run(
            () =>
              'applicationId' in target
                ? proposeInterviewAction(target.applicationId, input)
                : proposeNewTimesAction(target.interviewId, input),
            () => {
              close();
              openDeskPart('interviews');
              toast(
                input.slots.length === 1
                  ? `Sent to ${candidateName}. They can accept the time or ask for another.`
                  : `${input.slots.length} times sent to ${candidateName}. They choose one.`,
                { duration: 6000 },
              );
            },
          )
        }
      />
    </Dialog>
  );
}

interface Option {
  key: number;
  value: string;
}
const nextKey = (options: Option[]) => Math.max(...options.map((option) => option.key)) + 1;

function PlanForm({
  id,
  earliest,
  initial = EMPTY,
  busy,
  onSend,
}: {
  id: string;
  earliest: string;
  initial?: InterviewFormValues;
  busy: TeamBusy[];
  onSend: (
    input: ReturnType<typeof valuesFrom> & { slots: string[]; isOverlapMeant: boolean },
  ) => void;
}) {
  // Each option keeps its own key, so removing one does not shift what was typed in others.
  const [options, setOptions] = useState<Option[]>([{ key: 0, value: '' }]);
  const [minutes, setMinutes] = useState(initial.durationMinutes);
  const chosen = options.map((option) => option.value).filter(Boolean);
  const overlaps = chosen
    .map((time) => ({ time, with: clashesWith(time, addMinutes(time, minutes), busy) }))
    .filter((each) => each.with.length > 0);
  const isFull = chosen.length >= MAX_SLOTS;
  const change = (next: Option[]) =>
    setOptions(next.length > 0 ? next : [{ key: nextKey(options), value: '' }]);
  const toggle = (time: string) => {
    if (chosen.includes(time)) {
      change(options.filter((option) => option.value !== time));
      return;
    }
    const empty = options.find((option) => !option.value);
    const next = empty
      ? options.map((option) => (option === empty ? { ...option, value: time } : option))
      : [...options, { key: nextKey(options), value: time }];
    change([...next].sort((a, b) => (a.value || '~').localeCompare(b.value || '~')));
  };
  const details = useRef<HTMLDetailsElement>(null);
  const [isAsked, setIsAsked] = useState(false);
  const submit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (chosen.length === 0) {
      setIsAsked(true);
      return;
    }
    onSend({
      ...valuesFrom(new FormData(event.currentTarget)),
      slots: chosen,
      isOverlapMeant: overlaps.length > 0,
    });
  };
  return (
    <form
      id={id}
      className={styles.plan}
      onSubmit={submit}
      aria-label="Plan the interview"
      // The browser can only point at what it can see.
      onInvalidCapture={(event) => {
        const { current } = details;
        if (current?.contains(event.target as Node)) current.open = true;
      }}
    >
      <section className={styles.left} aria-label="When">
        <div className={styles.lead}>
          <p>
            Press the times that suit you. <b>India time</b>
          </p>
          <span className={styles.count} data-full={isFull || undefined}>
            {chosen.length} of {MAX_SLOTS}
          </span>
        </div>
        {isAsked && chosen.length === 0 ? (
          <p role="alert" className={styles.missing}>
            Press at least one time first.
          </p>
        ) : null}
        <WeekPicker
          earliest={earliest}
          latest={`${addDays(earliest.slice(0, 10), MAX_DAYS_AHEAD - 1)}T23:59`}
          chosen={chosen}
          minutes={minutes}
          isFull={isFull}
          busy={busy}
          onToggle={toggle}
        />
      </section>
      <section className={styles.right} aria-label="What you send">
        <Overlaps overlaps={overlaps} />
        <Preview times={chosen} minutes={minutes} />
        <details ref={details} className={styles.details}>
          <summary>
            <span>
              Details
              <small>Length, link, who comes, exact times</small>
            </span>
            <Icon name="down" size="sm" />
          </summary>
          <div>
            <DetailFields
              initial={initial}
              noteLabel="Note to the candidate"
              onLength={setMinutes}
            />
            <fieldset className={styles.exact}>
              <legend>
                Exact times
                <Popover isIconOnly label="About exact times">
                  For a time that is not on the half hour, or is before 9 am or after 8:30 pm.
                </Popover>
              </legend>
              {options.map((option, index) => (
                <div key={option.key} className={styles.option}>
                  <Field
                    hideLabel
                    label={
                      options.length === 1
                        ? 'Day and time, in India'
                        : `Option ${index + 1}, India time`
                    }
                    name="slot"
                    type="datetime-local"
                    min={earliest}
                    value={option.value}
                    onChange={(event) =>
                      change(
                        options.map((each) =>
                          each.key === option.key ? { ...each, value: event.target.value } : each,
                        ),
                      )
                    }
                  />
                  {options.length > 1 ? (
                    <Button
                      iconOnly
                      size="sm"
                      variant="ghost"
                      aria-label={`Remove option ${index + 1}`}
                      title="Remove"
                      onClick={() => change(options.filter((each) => each.key !== option.key))}
                    >
                      <Icon name="x" size="sm" />
                    </Button>
                  ) : null}
                </div>
              ))}
              {options.length < MAX_SLOTS ? (
                <Button
                  size="sm"
                  variant="ghost"
                  onClick={() => change([...options, { key: nextKey(options), value: '' }])}
                >
                  <Icon name="plus" size="sm" />
                  Add another time
                </Button>
              ) : null}
            </fieldset>
          </div>
        </details>
      </section>
    </form>
  );
}

/** The chosen times that run into something else of the team's. Sent only once that is meant. */
function Overlaps({ overlaps }: { overlaps: { time: string; with: TeamBusy[] }[] }) {
  if (overlaps.length === 0) return null;
  const all = overlaps.flatMap((each) => each.with);
  const meant = all.some((each) => each.kind === 'booked')
    ? 'Yes, somebody else takes one of these interviews'
    : all.every((each) => each.isYours)
      ? 'Yes, offer it to both. It goes to whoever accepts first'
      : 'Yes, two of us can interview at the same time';
  return (
    <Fieldset
      // Another overlap is another question.
      key={all.map((each) => `${each.interviewId}${each.from}`).join()}
      className={styles.overlaps}
      data-testid="overlaps"
      missing="Tick this if you mean it, or take that time off."
    >
      <legend className="visually-hidden">Times that overlap</legend>
      <ul>
        {overlaps.map(({ time, with: others }) => (
          <li key={time}>
            <Icon name="info" size="sm" />
            <span>
              <b>
                {writeNearDay(time.slice(0, 10))}, {clockWords(time.slice(11))}
              </b>{' '}
              {others
                .map(
                  (each) =>
                    `is ${each.kind === 'booked' ? 'booked with' : 'offered to'} ${each.candidateName}${
                      each.isYours || !each.organiserName ? '' : ` by ${each.organiserName}`
                    } from ${clockWords(each.from.slice(11))} to ${clockWords(each.to.slice(11))}`,
                )
                .join(' and ')}
              .
            </span>
          </li>
        ))}
      </ul>
      <label>
        <input type="checkbox" name="overlap" required />
        {meant}
      </label>
    </Fieldset>
  );
}

/** The same tiles the candidate gets, small and not to be pressed. */
function Preview({ times, minutes }: { times: string[]; minutes: number }) {
  const inOrder = [...new Set(times)].sort();
  return (
    <div className={styles.preview}>
      <p className={styles.previewName}>
        <Icon name="eye" size="sm" />
        What the candidate sees
      </p>
      {inOrder.length === 0 ? (
        <p className={styles.previewFoot}>Your times appear here as you press them.</p>
      ) : (
        <>
          <ul>
            {inOrder.map((time) => {
              const { weekday, date, month } = dayParts(time.slice(0, 10));
              return (
                <li key={time}>
                  <span className="visually-hidden">{writeNearDay(time.slice(0, 10))}</span>
                  <span aria-hidden="true">
                    {weekday} {date} {month}
                  </span>
                  <b>{clockWords(time.slice(11))}</b>
                </li>
              );
            })}
          </ul>
          <p className={styles.previewFoot}>{durationText(minutes)}, India time</p>
        </>
      )}
    </div>
  );
}
