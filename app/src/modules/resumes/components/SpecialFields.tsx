'use client';

import { useId, useRef, useState } from 'react';
import { Button, ButtonLink, Field, Icon, TextAreaField } from '@/components/ui';
import type { AimJob } from '../review/types';
import type { Need } from '../templates';
import type { ResumeSettings, Special } from '../types';
import styles from './resume.module.css';

/**
 * What only some types have a place for. Each is asked for on the Resume screen while such a type
 * is in use, and stays off the page while it is empty.
 */
type SpecialKey = keyof Special;
interface Column {
  key: string;
  label: string;
  hint?: string;
  max: number;
  isLong?: boolean;
}
type Form =
  | { kind: 'text'; hint: string; max: number; rows: number }
  | { kind: 'lines'; hint: string; max: number; most: number }
  | { kind: 'rows'; add: string; most: number; columns: Column[] }
  | { kind: 'group'; columns: Column[]; hint: string };

const LABEL: Record<Need, string> = {
  next: 'What you want next',
  responsibilities: 'Positions of responsibility',
  publications: 'Publications',
  teaching: 'Teaching',
  research: 'Research interests',
  clients: 'Clients',
  schooling: 'Class 12, class 10 and marks',
  licences: 'Licences and registrations',
  service: 'What your service means',
  stories: 'Your stories',
  targets: 'Targets and results',
  pause: 'Your break',
  personal: 'Personal details',
  letter: 'Your letter',
  photo: 'Photo',
  aim: 'The job it is for',
  projects: 'Projects',
  marks: 'College marks',
  languages: 'Languages',
};
export const needLabel = (need: Need) => LABEL[need];

const FORM: Record<SpecialKey, Form> = {
  next: {
    kind: 'text',
    hint: 'One or two sentences. For example: I want to lead payments for a company whose customers are small shops.',
    max: 400,
    rows: 3,
  },
  responsibilities: {
    kind: 'lines',
    hint: 'One per line, with where and when. For example: Placement coordinator for 120 students, 2025',
    max: 400,
    most: 12,
  },
  publications: {
    kind: 'lines',
    hint: 'One per line, newest first, written the way your field cites them.',
    max: 600,
    most: 60,
  },
  teaching: { kind: 'lines', hint: 'One per line: course, place and years.', max: 400, most: 20 },
  research: { kind: 'text', hint: 'Two or three lines.', max: 600, rows: 3 },
  clients: {
    kind: 'lines',
    hint: 'One per line, best known first. Only those you may name.',
    max: 160,
    most: 16,
  },
  schooling: {
    kind: 'rows',
    add: 'Add an examination',
    most: 4,
    columns: [
      { key: 'exam', label: 'Examination', hint: 'Class 12, science', max: 80 },
      { key: 'board', label: 'Board or university', max: 120 },
      { key: 'year', label: 'Year', max: 20 },
      { key: 'marks', label: 'Marks', hint: 'As on the marksheet', max: 40 },
    ],
  },
  licences: {
    kind: 'rows',
    add: 'Add a licence',
    most: 8,
    columns: [
      { key: 'name', label: 'Licence', hint: 'Registered nurse and midwife', max: 120 },
      { key: 'number', label: 'Number', hint: 'Left off your web resume', max: 60 },
      { key: 'issuer', label: 'Given by', max: 120 },
      { key: 'until', label: 'Valid until', max: 40 },
    ],
  },
  service: {
    kind: 'rows',
    add: 'Add a role',
    most: 8,
    columns: [
      { key: 'was', label: 'In the service', hint: 'Company commander, 120 soldiers', max: 160 },
      {
        key: 'means',
        label: 'In a company',
        hint: 'Head of a 120-person operation with its own budget',
        max: 300,
        isLong: true,
      },
    ],
  },
  stories: {
    kind: 'rows',
    add: 'Add a story',
    most: 6,
    columns: [
      { key: 'title', label: 'Name it', max: 160 },
      { key: 'problem', label: 'The problem', max: 500, isLong: true },
      { key: 'action', label: 'What you did', max: 700, isLong: true },
      { key: 'result', label: 'What came of it', max: 400, isLong: true },
    ],
  },
  targets: {
    kind: 'rows',
    add: 'Add a period',
    most: 10,
    columns: [
      { key: 'period', label: 'Period', hint: 'April to June 2026', max: 40 },
      { key: 'goal', label: 'Target', hint: '₹40 lakh', max: 40 },
      { key: 'got', label: 'Result', hint: '₹46 lakh', max: 40 },
      { key: 'note', label: 'How', hint: 'Optional', max: 160 },
    ],
  },
  pause: {
    kind: 'group',
    hint: 'Say as much as you are comfortable with. A plain line is better than a hole in the dates.',
    columns: [
      { key: 'dates', label: 'When', hint: 'Mar 2024 to Jun 2026', max: 60 },
      { key: 'reason', label: 'What it was for', hint: 'Caring for a parent', max: 160 },
    ],
  },
  personal: {
    kind: 'group',
    hint: 'Fill in only what the employer asks for. This never goes on your web resume, and never put a passport or identity number here.',
    columns: [
      { key: 'nationality', label: 'Nationality', max: 60 },
      { key: 'born', label: 'Date of birth', hint: 'Optional', max: 40 },
      { key: 'visa', label: 'Visa or right to work', max: 120 },
      { key: 'driving', label: 'Driving licence', hint: 'Optional', max: 80 },
    ],
  },
  letter: {
    kind: 'group',
    hint: 'Leave it empty for a short letter made from your profile.',
    columns: [
      { key: 'to', label: 'To', hint: 'Dear Priya Rao', max: 160 },
      { key: 'body', label: 'The letter', max: 3000, isLong: true },
    ],
  },
};

export const isSpecial = (need: Need): need is SpecialKey => Object.hasOwn(FORM, need);
const holds = (value: unknown): boolean =>
  typeof value === 'string'
    ? value.trim() !== ''
    : typeof value === 'object' && value !== null && Object.values(value).some(holds);

export function isFilled(
  need: Need,
  { special, extras }: ResumeSettings,
  { aim, photo }: { aim: AimJob | null; photo: string | null },
): boolean {
  switch (need) {
    case 'photo':
      return photo !== null;
    case 'aim':
      return aim !== null;
    case 'projects':
    case 'marks':
    case 'languages':
      return holds(extras[need]);
    default:
      return holds(special[need]);
  }
}

export function SpecialFields({
  need,
  special,
  onChange,
}: {
  need: SpecialKey;
  special: Special;
  onChange: (update: (special: Special) => Special) => void;
}) {
  const form = FORM[need];
  const value = special[need];
  const set = (next: unknown) => onChange((now) => ({ ...now, [need]: next }) as Special);
  const cell = (column: Column, name: string, text: string, put: (text: string) => void) => {
    const shared = {
      name,
      label: column.label,
      value: text,
      maxLength: column.max,
      ...(column.hint ? { hint: column.hint } : {}),
    };
    return column.isLong ? (
      <TextAreaField
        key={column.key}
        {...shared}
        rows={column.max > 1000 ? 9 : 3}
        onChange={(event) => put(event.target.value)}
      />
    ) : (
      <Field key={column.key} {...shared} onChange={(event) => put(event.target.value)} />
    );
  };

  switch (form.kind) {
    case 'text':
      return (
        <TextAreaField
          name={need}
          label={LABEL[need]}
          hint={form.hint}
          rows={form.rows}
          maxLength={form.max}
          value={value as string}
          onChange={(event) => set(event.target.value)}
        />
      );
    case 'lines':
      return (
        <TextAreaField
          name={need}
          label={LABEL[need]}
          hint={form.hint}
          rows={5}
          value={(value as string[]).join('\n')}
          onChange={(event) =>
            set(
              event.target.value === ''
                ? []
                : event.target.value
                    .split('\n')
                    .slice(0, form.most)
                    .map((line) => line.slice(0, form.max)),
            )
          }
        />
      );
    case 'group': {
      const group = value as unknown as Record<string, string | string[]>;
      return (
        <div className={styles.fields}>
          <p className={styles.small}>{form.hint}</p>
          {form.columns.map((column) =>
            cell(column, `${need}-${column.key}`, String(group[column.key] ?? ''), (text) =>
              set({ ...group, [column.key]: text }),
            ),
          )}
          {need === 'pause' ? (
            <TextAreaField
              name="pause-points"
              label="What you did in that time"
              hint="Optional. One per line: a course, some paid work, something you ran."
              rows={3}
              value={special.pause.points.join('\n')}
              onChange={(event) =>
                set({
                  ...special.pause,
                  points:
                    event.target.value === ''
                      ? []
                      : event.target.value
                          .split('\n')
                          .slice(0, 5)
                          .map((line) => line.slice(0, 300)),
                })
              }
            />
          ) : null}
        </div>
      );
    }
    case 'rows': {
      const rows = value as unknown as Record<string, string>[];
      const empty = Object.fromEntries(form.columns.map((column) => [column.key, '']));
      return (
        <div className={styles.fields}>
          {rows.map((row, index) => {
            const first = form.columns[0] as Column;
            const name = row[first.key]?.trim() || `${first.label} ${index + 1}`;
            return (
              <fieldset key={index} className={styles.project}>
                <legend>{name}</legend>
                {form.columns.map((column) =>
                  cell(column, `${need}-${index}-${column.key}`, row[column.key] ?? '', (text) =>
                    set(
                      rows.map((one, at) => (at === index ? { ...one, [column.key]: text } : one)),
                    ),
                  ),
                )}
                <Button
                  size="sm"
                  variant="ghost"
                  aria-label={`Remove ${name}`}
                  onClick={() => set(rows.filter((_, at) => at !== index))}
                >
                  <Icon name="trash" size="sm" />
                  Remove
                </Button>
              </fieldset>
            );
          })}
          {rows.length < form.most ? (
            <Button onClick={() => set([...rows, empty])}>
              <Icon name="plus" size="sm" />
              {form.add}
            </Button>
          ) : null}
        </div>
      );
    }
  }
}

export function AimField({ aim }: { aim: AimJob | null }) {
  return (
    <div className={styles.fields}>
      <p className={styles.small}>
        {aim
          ? `Aimed at ${aim.title} at ${aim.company}. What they ask for comes from their own posting.`
          : 'Pick the job, and this type sets what they ask for beside where you have done it.'}
      </p>
      <ButtonLink href="/resume/review" size="sm">
        {aim ? 'Aim at another job' : 'Pick a job'}
      </ButtonLink>
    </div>
  );
}

const PHOTO = '/api/resume/photo';
/** A picture, for the few places that still expect one. */
export function PhotoField({
  photo,
  onChange,
}: {
  photo: string | null;
  onChange: (photo: string | null) => void;
}) {
  const input = useRef<HTMLInputElement>(null);
  const [isBusy, setIsBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const id = useId();
  async function send(body: FormData | null) {
    setIsBusy(true);
    setError(null);
    try {
      const response = await fetch(PHOTO, body ? { method: 'POST', body } : { method: 'DELETE' });
      if (!response.ok) {
        const answer = (await response.json().catch(() => null)) as { error?: string } | null;
        throw new Error(answer?.error ?? 'That picture could not be saved. Try another.');
      }
      onChange(body ? `${PHOTO}?v=${Date.now()}` : null);
    } catch (problem) {
      setError(problem instanceof Error ? problem.message : 'Not saved. Check your connection.');
    }
    setIsBusy(false);
  }
  return (
    <div className={styles.fields}>
      <p className={styles.small}>
        Employers in the Gulf and parts of Europe expect one. Elsewhere leave it out: it can count
        against you. It is on your own files only. Your web resume has a photo of its own.
      </p>
      {photo ? (
        // eslint-disable-next-line @next/next/no-img-element -- the person's own, from our route
        <img className={styles.photo} src={photo} alt="Your photo" />
      ) : null}
      <input
        ref={input}
        id={id}
        type="file"
        accept="image/jpeg,image/png,image/webp"
        className="visually-hidden"
        aria-label="Photo"
        onChange={(event) => {
          const file = event.target.files?.[0];
          event.target.value = '';
          if (!file) return;
          const body = new FormData();
          body.set('photo', file);
          void send(body);
        }}
      />
      <div className={styles.photoActions}>
        <Button size="sm" busy={isBusy} onClick={() => input.current?.click()}>
          <Icon name="upload" size="sm" />
          {photo ? 'Change the photo' : 'Add a photo'}
        </Button>
        {photo ? (
          <Button size="sm" variant="ghost" disabled={isBusy} onClick={() => send(null)}>
            Remove
          </Button>
        ) : null}
      </div>
      {error ? (
        <p role="alert" className={styles.bad}>
          {error}
        </p>
      ) : null}
    </div>
  );
}
