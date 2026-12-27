'use client';

import { useState, type FormEvent } from 'react';
import {
  acceptSlotAction,
  addOutsideInterviewAction,
  askForOtherTimesAction,
  proposeInterviewAction,
  proposeNewTimesAction,
  updateInterviewDetailsAction,
  updateOutsideInterviewAction,
} from '@/app/actions/interviews';
import { panelStyles as styles, Problem, useRun } from '@/components/forms';
import { Button, Field, Icon, SelectField, TextAreaField } from '@/components/ui';
import {
  ATTENDEES_LIMIT,
  CHANGE_NOTE_LIMIT,
  DURATIONS,
  durationText,
  FORMAT_LABEL,
  FORMATS,
  MAX_SLOTS,
  NOTE_LIMIT,
  PLACE_LIMIT,
  type InterviewFormat,
} from '../types';
import own from './interviews.module.css';

const PLACE: Record<InterviewFormat, { label: string; hint: string }> = {
  video: {
    label: 'Video link',
    hint: 'Starts with https://. You can add it later.',
  },
  phone: { label: 'Phone number', hint: 'The number to call, or who calls whom.' },
  onsite: { label: 'Address', hint: 'Where to come, and who to ask for.' },
};

export interface InterviewFormValues {
  durationMinutes: number;
  format: InterviewFormat;
  place: string;
  attendees: string;
  note: string;
}
const EMPTY: InterviewFormValues = {
  durationMinutes: 45,
  format: 'video',
  place: '',
  attendees: '',
  note: '',
};

function DetailFields({
  initial,
  withLength = true,
  noteLabel,
}: {
  initial: InterviewFormValues;
  withLength?: boolean;
  noteLabel: string;
}) {
  const [format, setFormat] = useState(initial.format);
  return (
    <>
      {withLength ? (
        <div className={styles.pair}>
          <SelectField
            label="Format"
            name="format"
            value={format}
            onChange={(event) => setFormat(event.target.value as InterviewFormat)}
          >
            {FORMATS.map((each) => (
              <option key={each} value={each}>
                {FORMAT_LABEL[each]}
              </option>
            ))}
          </SelectField>
          <SelectField label="Length" name="duration" defaultValue={initial.durationMinutes}>
            {DURATIONS.map((minutes) => (
              <option key={minutes} value={minutes}>
                {durationText(minutes)}
              </option>
            ))}
          </SelectField>
        </div>
      ) : null}
      <Field
        label={PLACE[format].label}
        hint={PLACE[format].hint}
        name="place"
        defaultValue={initial.place}
        maxLength={PLACE_LIMIT}
        required={format === 'onsite'}
      />
      <Field
        label="Who will be there"
        name="attendees"
        defaultValue={initial.attendees}
        maxLength={ATTENDEES_LIMIT}
      />
      <TextAreaField
        label={noteLabel}
        name="note"
        rows={2}
        defaultValue={initial.note}
        maxLength={NOTE_LIMIT}
      />
    </>
  );
}

const detailsFrom = (form: FormData) => ({
  place: String(form.get('place') ?? ''),
  attendees: String(form.get('attendees') ?? ''),
  note: String(form.get('note') ?? ''),
});
const valuesFrom = (form: FormData) => ({
  ...detailsFrom(form),
  format: form.get('format'),
  durationMinutes: Number(form.get('duration')),
});

/** Offer times: for a new interview, or in place of the ones on offer or booked. */
export function ProposeTimes({
  target,
  label,
  earliest,
  initial = EMPTY,
  variant = 'outline',
}: {
  target: { applicationId: number } | { interviewId: number };
  label: string;
  /** The first minute that can be chosen, as the clock in India. */
  earliest: string;
  initial?: InterviewFormValues;
  variant?: 'outline' | 'primary';
}) {
  const [isOpen, setIsOpen] = useState(false);
  // Each option keeps its own key, so removing one does not shift what was typed in others.
  const [options, setOptions] = useState([0]);
  const { pending, error, run } = useRun();
  if (!isOpen) {
    return (
      <Button size="sm" variant={variant} onClick={() => setIsOpen(true)}>
        {label}
      </Button>
    );
  }
  const submit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const input = {
      ...valuesFrom(form),
      slots: form.getAll('slot').map(String).filter(Boolean),
    };
    run(
      () =>
        'applicationId' in target
          ? proposeInterviewAction(target.applicationId, input)
          : proposeNewTimesAction(target.interviewId, input),
      () => setIsOpen(false),
    );
  };
  return (
    <form className={styles.form} onSubmit={submit} aria-label={label}>
      {options.map((key, index) => (
        <div key={key} className={own.option}>
          <Field
            label={
              options.length === 1 ? 'Day and time, in India' : `Option ${index + 1}, India time`
            }
            name="slot"
            type="datetime-local"
            min={earliest}
            required={index === 0}
          />
          {options.length > 1 ? (
            <Button
              iconOnly
              variant="ghost"
              aria-label={`Remove option ${index + 1}`}
              title="Remove"
              onClick={() => setOptions(options.filter((other) => other !== key))}
            >
              <Icon name="x" size="sm" />
            </Button>
          ) : null}
        </div>
      ))}
      <div className={styles.row}>
        {options.length < MAX_SLOTS ? (
          <Button
            size="sm"
            variant="quiet"
            onClick={() => setOptions([...options, Math.max(...options) + 1])}
          >
            Add another time
          </Button>
        ) : null}
      </div>
      <DetailFields initial={initial} noteLabel="Note to the candidate" />
      <Problem error={error} />
      <div className={styles.row}>
        <Button type="submit" size="sm" variant="primary" busy={pending}>
          Send times to the candidate
        </Button>
        <Button size="sm" variant="quiet" onClick={() => setIsOpen(false)}>
          Cancel
        </Button>
      </div>
    </form>
  );
}

/** Change the link, who will be there or the note, without moving the time. */
export function EditDetails({
  interviewId,
  initial,
}: {
  interviewId: number;
  initial: InterviewFormValues;
}) {
  const [isOpen, setIsOpen] = useState(false);
  const { pending, error, run } = useRun();
  if (!isOpen) {
    return (
      <Button size="sm" variant="quiet" onClick={() => setIsOpen(true)}>
        {initial.place ? 'Edit details' : 'Add the link or number'}
      </Button>
    );
  }
  return (
    <form
      className={styles.form}
      aria-label="Edit interview details"
      onSubmit={(event) => {
        event.preventDefault();
        const input = detailsFrom(new FormData(event.currentTarget));
        run(
          () => updateInterviewDetailsAction(interviewId, input),
          () => setIsOpen(false),
        );
      }}
    >
      <DetailFields initial={initial} withLength={false} noteLabel="Note to the candidate" />
      <Problem error={error} />
      <div className={styles.row}>
        <Button type="submit" size="sm" variant="primary" busy={pending}>
          Save and tell the candidate
        </Button>
        <Button size="sm" variant="quiet" onClick={() => setIsOpen(false)}>
          Cancel
        </Button>
      </div>
    </form>
  );
}

export interface SlotChoice {
  id: number;
  /** The whole moment in words, for the name of the button. */
  text: string;
  day: string;
  time: string;
  isPast: boolean;
}

/** The times on offer. Accepting is one press: it can still be moved or cancelled after. */
export function ChooseSlot({ interviewId, slots }: { interviewId: number; slots: SlotChoice[] }) {
  const { pending, error, run } = useRun();
  const [chosen, setChosen] = useState<number | null>(null);
  return (
    <>
      <ul className={own.slots} data-testid="slots">
        {slots.map((slot) => (
          <li key={slot.id}>
            <button
              type="button"
              className={own.slot}
              aria-label={slot.isPast ? `${slot.text}, passed` : `Accept ${slot.text}`}
              aria-busy={pending && chosen === slot.id}
              disabled={slot.isPast || pending}
              onClick={() => {
                setChosen(slot.id);
                run(() => acceptSlotAction(interviewId, slot.id));
              }}
            >
              <span>{slot.day}</span>
              <strong>{slot.time}</strong>
              <em>
                {slot.isPast
                  ? 'Passed'
                  : pending && chosen === slot.id
                    ? 'Accepting'
                    : 'Accept this time'}
              </em>
            </button>
          </li>
        ))}
      </ul>
      <Problem error={error} />
    </>
  );
}

export function AskForTimes({ interviewId, isBooked }: { interviewId: number; isBooked: boolean }) {
  const [isOpen, setIsOpen] = useState(false);
  const { pending, error, run } = useRun();
  if (!isOpen) {
    return (
      <Button size="sm" onClick={() => setIsOpen(true)}>
        {isBooked ? 'Ask to move it' : 'Ask for other times'}
      </Button>
    );
  }
  return (
    <form
      className={styles.form}
      aria-label="Ask for other times"
      onSubmit={(event) => {
        event.preventDefault();
        const note = String(new FormData(event.currentTarget).get('note') ?? '');
        run(
          () => askForOtherTimesAction(interviewId, note),
          () => setIsOpen(false),
        );
      }}
    >
      <TextAreaField
        label="When could you do it?"
        name="note"
        rows={2}
        maxLength={CHANGE_NOTE_LIMIT}
        placeholder="After 5 pm on weekdays, or any time on Saturday"
        hint="The hiring team reads this."
      />
      {isBooked ? (
        <p className={styles.small}>
          You give up the booked time. The interview is on again once you accept a new one.
        </p>
      ) : null}
      <Problem error={error} />
      <div className={styles.row}>
        <Button type="submit" size="sm" variant="primary" busy={pending}>
          Ask the hiring team
        </Button>
        <Button size="sm" variant="quiet" onClick={() => setIsOpen(false)}>
          Go back
        </Button>
      </div>
    </form>
  );
}

export interface OutsideValues extends InterviewFormValues {
  interviewId: number;
  pitchId: number | null;
  companyName: string;
  roleTitle: string;
  /** The clock in India. */
  startsAt: string;
}

/** An interview arranged elsewhere: add one, or change one already added. */
export function AddOutsideInterview({
  pitchId,
  current,
}: {
  /** The pitch it came from. The names are then known. */
  pitchId?: number;
  current?: OutsideValues;
}) {
  const [isOpen, setIsOpen] = useState(false);
  const { pending, error, run } = useRun();
  const pitch = current?.pitchId ?? pitchId ?? null;
  const label = current ? 'Edit' : 'Add an interview';
  if (!isOpen) {
    return (
      <Button size="sm" variant={current ? 'quiet' : 'outline'} onClick={() => setIsOpen(true)}>
        {label}
      </Button>
    );
  }
  const submit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const input = {
      ...valuesFrom(form),
      ...(pitch === null ? {} : { pitchId: pitch }),
      companyName: String(form.get('company') ?? ''),
      roleTitle: String(form.get('role') ?? ''),
      startsAt: String(form.get('startsAt') ?? ''),
    };
    run(
      () =>
        current
          ? updateOutsideInterviewAction(current.interviewId, input)
          : addOutsideInterviewAction(input),
      () => setIsOpen(false),
    );
  };
  return (
    <form
      className={styles.form}
      onSubmit={submit}
      aria-label={current ? 'Edit the interview' : 'Add an interview arranged elsewhere'}
    >
      {pitch === null ? (
        <div className={styles.pair}>
          <Field
            label="Company"
            name="company"
            required
            maxLength={200}
            defaultValue={current?.companyName}
          />
          <Field
            label="Role"
            name="role"
            required
            maxLength={300}
            defaultValue={current?.roleTitle}
          />
        </div>
      ) : null}
      <Field
        label="Starts, India time"
        name="startsAt"
        type="datetime-local"
        required
        defaultValue={current?.startsAt}
      />
      <DetailFields initial={current ?? EMPTY} noteLabel="Your notes" />
      <p className={styles.small}>Only you see this. The company is not told.</p>
      <Problem error={error} />
      <div className={styles.row}>
        <Button type="submit" size="sm" variant="primary" busy={pending}>
          Save interview
        </Button>
        <Button size="sm" variant="quiet" onClick={() => setIsOpen(false)}>
          Cancel
        </Button>
      </div>
    </form>
  );
}
