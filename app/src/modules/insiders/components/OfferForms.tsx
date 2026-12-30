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
import { Button, Dialog, Field, Fieldset, Icon, SelectField, TextAreaField } from '@/components/ui';
import {
  ABOUT_MAX,
  formatPaise,
  INSIDER_SHARE_PERCENT,
  INSIDER_TERMS,
  LANGUAGE_LABEL,
  LANGUAGES,
  payoutFor,
  SESSION_KINDS,
  SLOT_STEP_MINUTES,
  TOPIC_LABEL,
  TOPICS,
  type InsiderTerm,
} from '../constants';
import type { OwnInsider } from '../profile';
import {
  formatDate,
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

type Details = Pick<
  OwnInsider,
  | 'firstName'
  | 'roleTitle'
  | 'about'
  | 'topics'
  | 'languages'
  | 'sessionMinutes'
  | 'prices'
  | 'hasCurrentTerms'
>;
const TERMS = Object.entries(INSIDER_TERMS) as [InsiderTerm, string][];

/** What the form holds, as the server action takes it. */
export function readDetails(form: FormData) {
  return {
    firstName: form.get('firstName'),
    roleTitle: form.get('roleTitle'),
    about: form.get('about'),
    topics: form.getAll('topics'),
    languages: form.getAll('languages'),
    sessionMinutes: form.getAll('minutes').map(Number),
    prices: Object.fromEntries(
      SESSION_KINDS.map(({ minutes, pricePaise }) => [
        minutes,
        Number(form.get(`price-${minutes}`) ?? pricePaise),
      ]),
    ),
    terms: Object.fromEntries(TERMS.map(([term]) => [term, form.has(`term-${term}`)])),
  };
}

export function WhoFields({ own }: { own: Details | null }) {
  return (
    <>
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
    </>
  );
}

export function TalkFields({ own }: { own: Details | null }) {
  return (
    <>
      <fieldset className={styles.group}>
        <legend>Topics</legend>
        <div className={styles.chips}>
          {TOPICS.map((topic) => (
            <label key={topic} className={styles.chip}>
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
        <div className={styles.chips}>
          {LANGUAGES.map((language) => (
            <label key={language} className={styles.chip}>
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
    </>
  );
}

/** A length, whether it is offered, and what it costs. What reaches the insider is said beside it. */
export function LengthFields({ own }: { own: Details | null }) {
  return (
    <fieldset className={styles.group}>
      <legend>Lengths and prices</legend>
      {SESSION_KINDS.map((kind) => (
        <PriceField
          key={kind.minutes}
          kind={kind}
          isOffered={own ? own.sessionMinutes.includes(kind.minutes) : true}
          price={own?.prices[kind.minutes] ?? kind.pricePaise}
        />
      ))}
      <p className={styles.small}>
        You keep {INSIDER_SHARE_PERCENT}% of the price. Rolish pays the payment fees and any tax on
        the sale from its {100 - INSIDER_SHARE_PERCENT}%. A new price counts for new bookings only.
      </p>
    </fieldset>
  );
}

function PriceField({
  kind,
  isOffered,
  price,
}: {
  kind: (typeof SESSION_KINDS)[number];
  isOffered: boolean;
  price: number;
}) {
  const [isOn, setOn] = useState(isOffered);
  const [chosen, setChosen] = useState(price);
  return (
    <div className={styles.priced} data-off={!isOn || undefined}>
      <label className={styles.check}>
        <input
          type="checkbox"
          name="minutes"
          value={kind.minutes}
          checked={isOn}
          onChange={(event) => setOn(event.target.checked)}
        />
        <span>{kind.minutes} minutes</span>
      </label>
      <div
        className={styles.priceSteps}
        role="radiogroup"
        aria-label={`Price for ${kind.minutes} minutes`}
      >
        {kind.prices.map((one) => (
          <label key={one}>
            <input
              type="radio"
              name={`price-${kind.minutes}`}
              value={one}
              checked={chosen === one}
              disabled={!isOn}
              onChange={() => setChosen(one)}
            />
            <span>{formatPaise(one)}</span>
          </label>
        ))}
      </div>
      <p aria-live="polite">
        {isOn ? (
          <>
            You get <b>{formatPaise(payoutFor(chosen))}</b>
          </>
        ) : (
          'Not offered'
        )}
      </p>
    </div>
  );
}

/** One tick each: every statement is read and agreed to on its own. */
export function TermFields({ own }: { own: Details | null }) {
  return (
    <Fieldset className={styles.group} missing="Tick each one to go on.">
      <legend>Please confirm each of these</legend>
      <div className={styles.terms}>
        {TERMS.map(([term, statement]) => (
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
      </div>
    </Fieldset>
  );
}

/** Change what is already there: everything on one form. */
export function ProfileForm({ own }: { own: Details }) {
  const [done, setDone] = useState<string | null>(null);
  const { pending, error, run } = useRun();
  return (
    <form
      className={styles.form}
      onChange={() => setDone(null)}
      onSubmit={(event) => {
        event.preventDefault();
        const input = readDetails(new FormData(event.currentTarget));
        run(
          () => saveInsiderProfileAction(input),
          () => setDone('Saved'),
        );
      }}
    >
      <WhoFields own={own} />
      <TalkFields own={own} />
      <LengthFields own={own} />
      <TermFields own={own} />
      <div className={styles.row}>
        <Button type="submit" busy={pending}>
          Save details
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
        <Button onClick={() => setOpen(true)}>Check again</Button>
      </div>
    );
  }
  if (isSent) {
    return (
      <form
        className={styles.form}
        onInput={() => confirm.setError(null)}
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
      onInput={() => ask.setError(null)}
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

const hoursOf = (row: Range) =>
  row.startMinute === 0 && row.endMinute === 1440
    ? 'all day'
    : `${formatMinute(row.startMinute)} to ${row.endMinute === 1440 ? 'midnight' : formatMinute(row.endMinute)}`;

const DAY_LETTERS = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];

/** The week as seven columns, midnight to midnight, with the free hours filled in. */
export function WeekStrip({ weekly }: { weekly: WeeklyHours[] }) {
  return (
    <div className={styles.week} aria-hidden="true">
      {DAY_LETTERS.map((letter, day) => (
        <div key={letter}>
          <svg width="100%" height="72">
            <rect width="100%" height="100%" rx="6" />
            {weekly
              .filter((row) => row.weekday === day + 1 && row.endMinute > row.startMinute)
              .map((row, index) => (
                <rect
                  key={index}
                  y={`${((row.startMinute / 1440) * 100).toFixed(2)}%`}
                  width="100%"
                  height={`${(((row.endMinute - row.startMinute) / 1440) * 100).toFixed(2)}%`}
                  rx="4"
                  className={styles.free}
                />
              ))}
          </svg>
          <span>{letter}</span>
        </div>
      ))}
    </div>
  );
}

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
  const hasHours = savedWeekly.length > 0 || savedChanges.length > 0;
  // Once there are hours, the week says them. The rows come when they are to be changed.
  const [isOpen, setOpen] = useState(!hasHours);
  const edit =
    <T,>(set: (value: T) => void) =>
    (value: T) => {
      setDone(null);
      set(value);
    };
  const editWeekly = edit(setWeekly);
  const editChanges = edit(setChanges);
  if (!isOpen) {
    return (
      <div className={styles.hours}>
        <WeekStrip weekly={weekly} />
        <ul className={styles.said}>
          {weekly.map((row, index) => (
            <li key={index}>
              {WEEKDAY_NAMES[row.weekday - 1]} <span>{hoursOf(row)}</span>
            </li>
          ))}
          {changes.map((row, index) => (
            <li key={`c${index}`}>
              {formatDate(row.onDate)}{' '}
              <span>
                {row.isAvailable ? 'Also free' : 'Not free'} {hoursOf(row)}
              </span>
            </li>
          ))}
        </ul>
        <div>
          <Button onClick={() => setOpen(true)}>Change hours</Button>
        </div>
      </div>
    );
  }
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
      <WeekStrip weekly={weekly} />
      <h3>Every week</h3>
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
          <Button
            variant="ghost"
            iconOnly
            aria-label={`Remove hours ${index + 1}`}
            onClick={() => editWeekly(without(weekly, index))}
          >
            <Icon name="x" size="sm" />
          </Button>
        </div>
      ))}
      <div>
        <Button
          size="sm"
          onClick={() =>
            editWeekly([...weekly, { weekday: 6, startMinute: 11 * 60, endMinute: 13 * 60 }])
          }
        >
          Add weekly hours
        </Button>
      </div>
      <h3>
        One day only <small>A day off, or extra time on one date</small>
      </h3>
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
          <Button
            variant="ghost"
            iconOnly
            aria-label={`Remove change ${index + 1}`}
            onClick={() => editChanges(without(changes, index))}
          >
            <Icon name="x" size="sm" />
          </Button>
        </div>
      ))}
      <div>
        <Button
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
        <Button type="submit" variant={hasHours ? 'outline' : 'primary'} busy={pending}>
          Save hours
        </Button>
        <Outcome error={error} done={done} />
      </div>
      <p className={styles.small}>All times are in India (IST). What is already booked stays.</p>
    </form>
  );
}

export function PauseAndStop({ isPaused }: { isPaused: boolean }) {
  const [isAsking, setAsking] = useState(false);
  const { pending, error, run } = useRun();
  return (
    <div className={styles.row}>
      <Button busy={pending} onClick={() => run(() => setPausedAction(!isPaused))}>
        {isPaused ? 'Show me to candidates again' : 'Pause: hide me for now'}
      </Button>
      <Button variant="ghost" aria-haspopup="dialog" onClick={() => setAsking(true)}>
        Stop being an insider
      </Button>
      <Outcome error={error} done={null} />
      <Dialog
        isAlert
        size="small"
        isOpen={isAsking}
        onClose={() => setAsking(false)}
        isLocked={pending}
        title="Stop being an insider?"
        actions={
          <>
            <Button
              variant="danger"
              busy={pending}
              onClick={() => run(stopBeingInsiderAction, () => setAsking(false))}
            >
              Yes, stop
            </Button>
            <Button variant="ghost" onClick={() => setAsking(false)}>
              No, go back
            </Button>
          </>
        }
      >
        You are hidden at once, and every session that is still to come is cancelled with a full
        refund to the candidate.
      </Dialog>
    </div>
  );
}
