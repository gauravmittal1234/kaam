'use client';

import { useRouter } from 'next/navigation';
import { useState, useTransition } from 'react';
import { closeJobPersonAction, saveJobPersonAction } from '@/app/actions/saved-jobs';
import { reach } from '@/components/forms';
import {
  Avatar,
  Button,
  Card,
  CardHeader,
  Dialog,
  Field,
  Icon,
  SelectField,
  useToast,
} from '@/components/ui';
import { writeNearDay } from '@/lib/india-time';
import { PERSON_NOTE, RELATION_LABEL, RELATIONS, type JobPerson, type Relation } from '../types';
import styles from './job-people.module.css';

/**
 * Who is behind a job: the hiring manager, the recruiter, somebody who can put in a word. The
 * candidate adds them here or in the side panel. Rolish writes to nobody because of this list.
 */
export function JobPeople({
  roleId,
  people,
  today,
}: {
  roleId: number;
  people: JobPerson[];
  /** YYYY-MM-DD in India. */
  today: string;
}) {
  const router = useRouter();
  const toast = useToast();
  const [isOpen, setOpen] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [relation, setRelation] = useState<Relation>('hiring_manager');
  const [pending, startTransition] = useTransition();

  const save = (form: FormData) =>
    startTransition(async () => {
      const text = (key: string) => String(form.get(key) ?? '');
      const result = await reach(() =>
        saveJobPersonAction(roleId, {
          relation,
          name: text('name'),
          title: text('title'),
          profileUrl: text('profile'),
          email: text('email'),
          note: text('note'),
          remindOn: text('remind'),
        }),
      );
      if (!result.ok) return setError(result.error);
      setOpen(false);
      toast(`${text('name').trim()} is on this job.`);
      router.refresh();
    });
  const close = (person: JobPerson, how: 'done' | 'removed') =>
    startTransition(async () => {
      const result = await reach(() => closeJobPersonAction(person.id, how));
      toast(
        result.ok
          ? how === 'done'
            ? 'Reminder done.'
            : `${person.name} is off this job.`
          : result.error,
      );
      router.refresh();
    });

  return (
    <Card data-testid="job-people">
      <CardHeader
        title="People on this job"
        actions={
          <Button
            size="sm"
            aria-haspopup="dialog"
            data-testid="add-job-person"
            onClick={() => {
              setError(null);
              setOpen(true);
            }}
          >
            <Icon name="plus" size="sm" />
            Add
          </Button>
        }
      />
      {people.length === 0 ? (
        <p className={styles.none}>
          Add the hiring manager or recruiter, and a pitch for this job is made out to them.
        </p>
      ) : (
        <ul className={styles.list}>
          {people.map((person) => (
            <li key={person.id}>
              <Avatar name={person.name} />
              <div>
                <p className={styles.name}>
                  {person.profileUrl ? (
                    <a href={person.profileUrl} target="_blank" rel="noopener noreferrer">
                      {person.name}
                      <span className="visually-hidden"> (opens in a new tab)</span>
                    </a>
                  ) : (
                    person.name
                  )}
                </p>
                <p>{[RELATION_LABEL[person.relation], person.title].filter(Boolean).join(' · ')}</p>
                {person.note ? <p className={styles.note}>{person.note}</p> : null}
                {person.remindOn && !person.isDone ? (
                  <p className={styles.remind} data-due={person.remindOn <= today || undefined}>
                    <Icon name="bell" size="sm" />
                    {person.remindOn <= today
                      ? 'Get back to them now'
                      : writeNearDay(person.remindOn)}
                  </p>
                ) : null}
              </div>
              <div className={styles.acts}>
                {person.remindOn && !person.isDone ? (
                  <Button
                    size="sm"
                    variant="ghost"
                    disabled={pending}
                    onClick={() => close(person, 'done')}
                  >
                    Done
                  </Button>
                ) : null}
                <Button
                  size="sm"
                  variant="ghost"
                  disabled={pending}
                  aria-label={`Take ${person.name} off this job`}
                  onClick={() => close(person, 'removed')}
                >
                  <Icon name="x" size="sm" />
                </Button>
              </div>
            </li>
          ))}
        </ul>
      )}
      <Dialog
        title="Add somebody to this job"
        isOpen={isOpen}
        isLocked={pending}
        onClose={() => setOpen(false)}
        size="small"
      >
        <form
          className={styles.form}
          onInput={() => setError(null)}
          onSubmit={(event) => {
            event.preventDefault();
            save(new FormData(event.currentTarget));
          }}
        >
          <SelectField
            name="relation"
            label="Who are they for this job?"
            value={relation}
            onChange={(event) => setRelation(event.target.value as Relation)}
          >
            {RELATIONS.map((key) => (
              <option key={key} value={key}>
                {RELATION_LABEL[key]}
              </option>
            ))}
          </SelectField>
          <Field name="name" label="Their name" maxLength={120} autoComplete="off" required />
          <Field name="title" label="Job title (optional)" maxLength={200} autoComplete="off" />
          <Field
            name="profile"
            label="LinkedIn profile (optional)"
            maxLength={400}
            autoComplete="off"
            inputMode="url"
          />
          <Field name="email" label="Work email (optional)" type="email" maxLength={255} />
          <Field name="note" label="Note to yourself (optional)" maxLength={PERSON_NOTE} />
          <Field name="remind" label="Remind me on (optional)" type="date" min={today} />
          {error ? (
            <p role="alert" className={styles.error}>
              {error}
            </p>
          ) : null}
          <Button type="submit" variant="primary" busy={pending}>
            Add to this job
          </Button>
        </form>
      </Dialog>
    </Card>
  );
}
