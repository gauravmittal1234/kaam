'use client';

import { useId, useState } from 'react';
import { clearReminderAction, setReminderAction } from '@/app/actions/reminders';
import { Problem, useRun } from '@/components/forms';
import {
  Button,
  Dialog,
  Field,
  Fieldset,
  Icon,
  Said,
  Short,
  useToast,
  Wide,
  type ButtonVariant,
} from '@/components/ui';
import { NOTE_LIMIT, type RemindChoice } from '../when';
import styles from './reminders.module.css';

export interface RemindOption {
  choice: RemindChoice;
  label: string;
  /** The day it comes to, in words. Null for the person's own date. */
  day: string | null;
}

/** One press for the usual wait. The line on the application says it from then on. */
export function RemindInAWeek({
  pitchId,
  variant = 'primary',
}: {
  pitchId: number;
  variant?: ButtonVariant;
}) {
  const toast = useToast();
  const { pending, error, run } = useRun();
  return (
    <>
      <Button
        variant={variant}
        busy={pending}
        onClick={() =>
          run(
            () => setReminderAction(pitchId, { choice: 'next_week', day: '', note: '' }),
            () => toast('We remind you in a week.'),
          )
        }
      >
        <Icon name="bell" size="sm" />
        <span>
          Remind me<Said> in a week</Said>
        </span>
      </Button>
      <Problem error={error} />
    </>
  );
}

/** One line on an application: the reminder that is set, or the way to set one. */
export function RemindMe({
  pitchId,
  about,
  reminder,
  options,
  limits,
}: {
  pitchId: number;
  about: string;
  reminder: { day: string; date: string; note: string | null; isDue: boolean } | null;
  options: RemindOption[];
  limits: { min: string; max: string };
}) {
  const id = useId();
  const toast = useToast();
  const [isOpen, setIsOpen] = useState(false);
  const saving = useRun();
  const clearing = useRun();
  const [choice, setChoice] = useState<RemindChoice | null>(null);
  const [day, setDay] = useState('');
  const [note, setNote] = useState('');
  const open = () => {
    saving.setError(null);
    // One that is set opens as it is, on its own date.
    setChoice(reminder && !reminder.isDue ? 'date' : null);
    setDay(reminder && !reminder.isDue ? reminder.date : '');
    setNote(reminder?.note ?? '');
    setIsOpen(true);
  };
  const clear = () =>
    clearing.run(
      () => clearReminderAction(pitchId),
      () => toast(reminder?.isDue ? 'Reminder done.' : 'Reminder removed.'),
    );

  return (
    <div
      className={styles.line}
      data-testid="reminder"
      data-due={reminder?.isDue || undefined}
      data-unset={reminder === null || undefined}
    >
      <div className={styles.words}>
        <Icon name="bell" size="sm" />
        {reminder ? (
          <p>
            <strong>
              {reminder.isDue ? 'Your reminder came' : 'We remind you'} on {reminder.day}
            </strong>
            {reminder.note ? <span data-testid="reminder-note">{reminder.note}</span> : null}
          </p>
        ) : (
          <p>
            <Wide>Want to come back to this later?</Wide>
            <Short>Follow up</Short>
          </p>
        )}
      </div>
      <div className={styles.actions}>
        {reminder ? (
          <Button size="sm" variant="ghost" busy={clearing.pending} onClick={clear}>
            {reminder.isDue ? 'Done' : 'Remove'}
          </Button>
        ) : null}
        <Button size="sm" variant="quiet" aria-haspopup="dialog" onClick={open}>
          {reminder ? (reminder.isDue ? 'Remind me again' : 'Change') : 'Remind me'}
        </Button>
      </div>
      <Problem error={clearing.error} />
      <Dialog
        title="Remind me"
        isOpen={isOpen}
        isLocked={saving.pending}
        onClose={() => setIsOpen(false)}
        actions={
          <>
            <Button type="submit" form={id} variant="primary" busy={saving.pending}>
              Set reminder
            </Button>
            <Button variant="quiet" disabled={saving.pending} onClick={() => setIsOpen(false)}>
              Go back
            </Button>
          </>
        }
      >
        <form
          id={id}
          className={styles.form}
          onSubmit={(event) => {
            event.preventDefault();
            saving.run(
              () => setReminderAction(pitchId, { choice, day, note }),
              () => {
                setIsOpen(false);
                toast('Reminder set.');
              },
            );
          }}
        >
          <p className={styles.about}>{about}</p>
          <Fieldset className={styles.choices}>
            <legend>When?</legend>
            {options.map((option) => (
              <label key={option.choice}>
                <input
                  type="radio"
                  name="when"
                  value={option.choice}
                  required
                  checked={choice === option.choice}
                  onChange={() => setChoice(option.choice)}
                />
                <span>{option.label}</span>
                {option.day ? <small>{option.day}</small> : null}
              </label>
            ))}
          </Fieldset>
          {choice === 'date' ? (
            <Field
              name="day"
              label="Which day?"
              type="date"
              min={limits.min}
              max={limits.max}
              required
              value={day}
              onChange={(event) => setDay(event.target.value)}
            />
          ) : null}
          <Field
            name="note"
            label="Note (optional)"
            maxLength={NOTE_LIMIT}
            value={note}
            placeholder="Ask about the team size"
            hint="Only you see it. It is not in the email."
            onChange={(event) => setNote(event.target.value)}
          />
          <p className={styles.about}>
            It comes at 9 am India time, here and as one email that names no company or person.
          </p>
          <Problem error={saving.error} />
        </form>
      </Dialog>
    </div>
  );
}
