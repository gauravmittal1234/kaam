'use client';

import { useState } from 'react';
import {
  confirmInsiderWorkCodeAction,
  requestInsiderWorkCodeAction,
  saveAvailabilityAction,
  saveInsiderProfileAction,
  setPausedAction,
  stopBeingInsiderAction,
} from '@/app/actions/insiders';
import { Button, Field, SelectField, TextAreaField } from '@/components/ui';
import {
  ABOUT_MAX,
  formatPaise,
  INSIDER_TERMS,
  LANGUAGE_LABEL,
  LANGUAGES,
  SESSION_KINDS,
  SLOT_STEP_MINUTES,
  TOPIC_LABEL,
  TOPICS,
  type InsiderTerm,
} from '../constants';
import type { OwnInsider } from '../profile';
import {
  formatMinute,
  WEEKDAY_NAMES,
  type AvailabilityChange,
  type WeeklyHours,
} from '../schedule';
import styles from './insiders.module.css';
import { useRun } from './use-run';

function Outcome({ error, done }: { error: string | null; done: string | null }) {
  if (error) {
    return (
      <p className={styles.error} role="alert">
        {error}
      </p>
    );
  }
  return done ? (
    <span className={styles.done} role="status">
      {done}
    </span>
  ) : null;
}

export function ProfileForm({
  own,
}: {
  own: Pick<
    OwnInsider,
    | 'firstName'
    | 'roleTitle'
    | 'about'
    | 'topics'
    | 'languages'
    | 'sessionMinutes'
    | 'hasCurrentTerms'
  > | null;
}) {
  const [done, setDone] = useState<string | null>(null);
  const { pending, error, run } = useRun();
  const terms = Object.entries(INSIDER_TERMS) as [InsiderTerm, string][];
  return (
    <form
      className={styles.form}
      onChange={() => setDone(null)}
      onSubmit={(event) => {
        event.preventDefault();
        const form = new FormData(event.currentTarget);
        const input = {
          firstName: form.get('firstName'),
          roleTitle: form.get('roleTitle'),
          about: form.get('about'),
          topics: form.getAll('topics'),
          languages: form.getAll('languages'),
          sessionMinutes: form.getAll('minutes').map(Number),
          terms: Object.fromEntries(terms.map(([term]) => [term, form.has(`term-${term}`)])),
        };
        run(
          () => saveInsiderProfileAction(input),
          () => setDone('Saved'),
        );
      }}
    >
      <Field
        label="First name"
        name="firstName"
        required
        maxLength={40}
        autoComplete="given-name"
        defaultValue={own?.firstName}
        hint="Candidates see this, your role and your company. Never your full name or email."
      />
      <Field
        label="Your role"
        name="roleTitle"
        required
        maxLength={120}
        defaultValue={own?.roleTitle}
        hint="Keep it general if few people hold it: your colleagues could guess who you are from a rare title."
      />
      <TextAreaField
        label="What can you help with?"
        name="about"
        rows={3}
        maxLength={ABOUT_MAX}
        defaultValue={own?.about}
        hint="Optional. No links, email addresses or phone numbers."
      />
      <fieldset className={styles.group}>
        <legend>Topics</legend>
        <div className={styles.columns}>
          {TOPICS.map((topic) => (
            <label key={topic} className={styles.check}>
              <input
                type="checkbox"
                name="topics"
                value={topic}
                defaultChecked={own?.topics.includes(topic)}
              />
              <span>{TOPIC_LABEL[topic]}</span>
            </label>
          ))}
        </div>
      </fieldset>
      <fieldset className={styles.group}>
        <legend>Languages</legend>
        <div className={styles.columns}>
          {LANGUAGES.map((language) => (
            <label key={language} className={styles.check}>
              <input
                type="checkbox"
                name="languages"
                value={language}
                defaultChecked={own?.languages.includes(language)}
              />
              <span>{LANGUAGE_LABEL[language]}</span>
            </label>
          ))}
        </div>
      </fieldset>
      <fieldset className={styles.group}>
        <legend>Session lengths</legend>
        {SESSION_KINDS.map((kind) => (
          <label key={kind.minutes} className={styles.check}>
            <input
              type="checkbox"
              name="minutes"
              value={kind.minutes}
              defaultChecked={own ? own.sessionMinutes.includes(kind.minutes) : true}
            />
            <span>
              {kind.minutes} minutes: the candidate pays {formatPaise(kind.pricePaise)}, your payout
              is {formatPaise(kind.payoutPaise)}
            </span>
          </label>
        ))}
      </fieldset>
      <fieldset className={styles.group}>
        <legend>Please confirm each of these</legend>
        {terms.map(([term, statement]) => (
          <label key={term} className={styles.check}>
            <input
              type="checkbox"
              name={`term-${term}`}
              required
              defaultChecked={own?.hasCurrentTerms}
            />
            <span>{statement}</span>
          </label>
        ))}
      </fieldset>
      <div className={styles.row}>
        <Button type="submit" variant={own ? 'outline' : 'primary'} busy={pending}>
          {own ? 'Save details' : 'Save and continue'}
        </Button>
        <Outcome error={error} done={done} />
      </div>
    </form>
  );
}

export function WorkEmailForm({
  isCodePending,
  isChecked,
}: {
  isCodePending: boolean;
  /** A check is in force: the form opens on request, to renew it or to change employer. */
  isChecked: boolean;
}) {
  const [isSent, setSent] = useState(isCodePending);
  const [isOpen, setOpen] = useState(!isChecked || isCodePending);
  const ask = useRun();
  const confirm = useRun();
  if (!isOpen) {
    return (
      <div>
        <Button variant="quiet" onClick={() => setOpen(true)}>
          Check again
        </Button>
      </div>
    );
  }
  if (isSent) {
    return (
      <form
        className={styles.form}
        onSubmit={(event) => {
          event.preventDefault();
          const code = new FormData(event.currentTarget).get('code');
          confirm.run(
            () => confirmInsiderWorkCodeAction(code),
            () => {
              setSent(false);
              setOpen(false);
            },
          );
        }}
      >
        <Field
          label="Code"
          name="code"
          required
          inputMode="numeric"
          autoComplete="one-time-code"
          maxLength={20}
          error={confirm.error}
          hint="Eight digits, sent to your work address. It works for 10 minutes."
        />
        <div className={styles.row}>
          <Button type="submit" variant="primary" busy={confirm.pending}>
            Confirm
          </Button>
          <Button variant="ghost" onClick={() => setSent(false)}>
            Use another address
          </Button>
        </div>
      </form>
    );
  }
  return (
    <form
      className={styles.form}
      onSubmit={(event) => {
        event.preventDefault();
        const email = new FormData(event.currentTarget).get('email');
        ask.run(
          () => requestInsiderWorkCodeAction(email),
          () => setSent(true),
        );
      }}
    >
      <Field
        label="Work email"
        name="email"
        type="email"
        required
        autoComplete="off"
        error={ask.error}
        hint="We send one code there. The message does not say what it is for, but your employer’s mail system can see that Rolish wrote to you. We delete the address within about a day and keep only a scrambled form of it, to notice if it is used twice."
      />
      <div>
        <Button type="submit" variant="primary" busy={ask.pending}>
          Send code
        </Button>
      </div>
    </form>
  );
}

const STARTS = Array.from({ length: 1440 / SLOT_STEP_MINUTES }, (_, n) => n * SLOT_STEP_MINUTES);
const ENDS = STARTS.map((minute) => minute + SLOT_STEP_MINUTES);
interface Range {
  startMinute: number;
  endMinute: number;
}

function RangeFields({ row, onChange }: { row: Range; onChange: (row: Range) => void }) {
  return (
    <>
      <SelectField
        label="From"
        name="from"
        value={row.startMinute}
        onChange={(event) => onChange({ ...row, startMinute: Number(event.target.value) })}
      >
        {STARTS.map((minute) => (
          <option key={minute} value={minute}>
            {formatMinute(minute)}
          </option>
        ))}
      </SelectField>
      <SelectField
        label="To"
        name="to"
        value={row.endMinute}
        onChange={(event) => onChange({ ...row, endMinute: Number(event.target.value) })}
      >
        {ENDS.map((minute) => (
          <option key={minute} value={minute}>
            {minute === 1440 ? 'Midnight' : formatMinute(minute)}
          </option>
        ))}
      </SelectField>
    </>
  );
}

const replaced = <T,>(list: T[], index: number, row: T) =>
  list.map((old, at) => (at === index ? row : old));
const without = <T,>(list: T[], index: number) => list.filter((_, at) => at !== index);

export function HoursForm({
  weekly: savedWeekly,
  changes: savedChanges,
  today,
}: {
  weekly: WeeklyHours[];
  changes: AvailabilityChange[];
  /** Today's date in India. */
  today: string;
}) {
  const [weekly, setWeekly] = useState(savedWeekly);
  const [changes, setChanges] = useState(savedChanges);
  const [done, setDone] = useState<string | null>(null);
  const { pending, error, run } = useRun();
  const edit =
    <T,>(set: (value: T) => void) =>
    (value: T) => {
      setDone(null);
      set(value);
    };
  const editWeekly = edit(setWeekly);
  const editChanges = edit(setChanges);
  return (
    <form
      className={styles.hours}
      onSubmit={(event) => {
        event.preventDefault();
        run(
          () => saveAvailabilityAction({ weekly, changes }),
          () => setDone('Hours saved'),
        );
      }}
    >
      <h3>Every week</h3>
      {weekly.length === 0 ? (
        <p className={styles.small}>No weekly hours yet. Add when you are usually free.</p>
      ) : null}
      {weekly.map((row, index) => (
        <div className={styles.hoursRow} key={index} role="group" aria-label={`Hours ${index + 1}`}>
          <SelectField
            label="Day"
            name="weekday"
            value={row.weekday}
            onChange={(event) =>
              editWeekly(replaced(weekly, index, { ...row, weekday: Number(event.target.value) }))
            }
          >
            {WEEKDAY_NAMES.map((name, at) => (
              <option key={name} value={at + 1}>
                {name}
              </option>
            ))}
          </SelectField>
          <RangeFields
            row={row}
            onChange={(range) => editWeekly(replaced(weekly, index, { ...row, ...range }))}
          />
          <Button variant="ghost" onClick={() => editWeekly(without(weekly, index))}>
            Remove
          </Button>
        </div>
      ))}
      <div>
        <Button
          variant="quiet"
          size="sm"
          onClick={() =>
            editWeekly([...weekly, { weekday: 6, startMinute: 11 * 60, endMinute: 13 * 60 }])
          }
        >
          Add weekly hours
        </Button>
      </div>
      <h3>One day only</h3>
      <p className={styles.small}>For a day off, or for extra time on one date.</p>
      {changes.map((row, index) => (
        <div
          className={styles.changeRow}
          key={index}
          role="group"
          aria-label={`Change ${index + 1}`}
        >
          <Field
            label="Date"
            name="date"
            type="date"
            required
            min={today}
            value={row.onDate}
            onChange={(event) =>
              editChanges(replaced(changes, index, { ...row, onDate: event.target.value }))
            }
          />
          <SelectField
            label="I am"
            name="available"
            value={row.isAvailable ? 'free' : 'busy'}
            onChange={(event) =>
              editChanges(
                replaced(changes, index, { ...row, isAvailable: event.target.value === 'free' }),
              )
            }
          >
            <option value="busy">Not free</option>
            <option value="free">Also free</option>
          </SelectField>
          <RangeFields
            row={row}
            onChange={(range) => editChanges(replaced(changes, index, { ...row, ...range }))}
          />
          <Button variant="ghost" onClick={() => editChanges(without(changes, index))}>
            Remove
          </Button>
        </div>
      ))}
      <div>
        <Button
          variant="quiet"
          size="sm"
          onClick={() =>
            editChanges([
              ...changes,
              { onDate: today, isAvailable: false, startMinute: 0, endMinute: 1440 },
            ])
          }
        >
          Add a date
        </Button>
      </div>
      <div className={styles.row}>
        <Button type="submit" busy={pending}>
          Save hours
        </Button>
        <Outcome error={error} done={done} />
      </div>
      <p className={styles.small}>
        All times are in India (IST). Sessions that are already booked stay as they are.
      </p>
    </form>
  );
}

export function PauseAndStop({ isPaused }: { isPaused: boolean }) {
  const [isAsking, setAsking] = useState(false);
  const { pending, error, run } = useRun();
  return (
    <div className={styles.hours}>
      <div className={styles.row}>
        <Button
          variant="quiet"
          busy={pending}
          onClick={() => run(() => setPausedAction(!isPaused))}
        >
          {isPaused ? 'Show me to candidates again' : 'Pause: hide me for now'}
        </Button>
        {isAsking ? null : (
          <Button variant="ghost" onClick={() => setAsking(true)}>
            Stop being an insider
          </Button>
        )}
      </div>
      {isAsking ? (
        <div className={styles.panel}>
          <p>
            Stop being an insider? You are hidden at once, and every session that is still to come
            is cancelled with a full refund to the candidate.
          </p>
          <div className={styles.row}>
            <Button
              busy={pending}
              onClick={() => run(stopBeingInsiderAction, () => setAsking(false))}
            >
              Yes, stop
            </Button>
            <Button variant="ghost" onClick={() => setAsking(false)}>
              No, go back
            </Button>
          </div>
        </div>
      ) : null}
      <Outcome error={error} done={null} />
    </div>
  );
}
