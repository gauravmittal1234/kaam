'use client';

import { useId, useState, type FormEvent } from 'react';
import { addPayNoteAction, removePayNoteAction } from '@/app/actions/pay';
import { Problem, RupeeField, useRun } from '@/components/forms';
import { Button, Field, Icon, SelectField } from '@/components/ui';
import { parseRupees } from '@/lib/rupees';
import { PAY_PERIOD_LABEL, PAY_PERIODS } from '../types';
import styles from './pay.module.css';

export interface PayNoteLine {
  id: number;
  /** "₹38 lakh a year". */
  figure: string;
  /** Typed by the candidate. Shown as text only. */
  source: string;
  addedOn: string;
}

/** The candidate's own figures: one button until there are some, then a list that opens. */
export function PayNotes({ roleId, notes }: { roleId: number; notes: PayNoteLine[] }) {
  const [isOpen, setIsOpen] = useState(false);
  const [isAdding, setIsAdding] = useState(false);
  const listId = useId();
  const add = (
    <Button
      size="sm"
      variant="ghost"
      onClick={() => {
        setIsAdding(true);
        setIsOpen(true);
      }}
    >
      <Icon name="plus" size="sm" />
      Add a figure you found
    </Button>
  );
  if (notes.length === 0 && !isAdding) return add;
  return (
    <>
      {notes.length > 0 ? (
        <Button
          size="sm"
          variant="ghost"
          aria-expanded={isOpen}
          aria-controls={listId}
          onClick={() => setIsOpen(!isOpen)}
        >
          <Icon name={isOpen ? 'down' : 'next'} size="sm" />
          Figures you found ({notes.length})
        </Button>
      ) : null}
      <div id={listId} className={styles.notesOpen} hidden={!isOpen}>
        {notes.length > 0 ? (
          <ul className={styles.postings}>
            {notes.map((note) => (
              <li key={note.id}>
                <strong>{note.figure}</strong>
                <span>
                  {note.source} · added {note.addedOn}
                </span>
                <RemovePayNote noteId={note.id} source={note.source} />
              </li>
            ))}
          </ul>
        ) : null}
        {isAdding ? <AddPayNote roleId={roleId} onDone={() => setIsAdding(false)} /> : add}
        <p className={styles.small}>
          Only you see these. They are not mixed into any range or shown to any company.
        </p>
      </div>
    </>
  );
}

function AddPayNote({ roleId, onDone }: { roleId: number; onDone: () => void }) {
  const { pending, error, run } = useRun();
  const submit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const low = parseRupees(String(form.get('low')));
    const high = parseRupees(String(form.get('high')));
    run(
      () =>
        addPayNoteAction(roleId, {
          lowInr: low ?? high,
          highInr: high ?? low,
          period: form.get('period'),
          source: form.get('source'),
        }),
      onDone,
    );
  };
  return (
    <form className={styles.form} onSubmit={submit} aria-label="Add a figure you found">
      <div className={styles.pair}>
        <RupeeField label="From (₹)" name="low" required />
        <RupeeField label="To (₹), if a range" name="high" hint="Leave empty for one figure" />
      </div>
      <SelectField label="For" name="period" defaultValue="year">
        {PAY_PERIODS.map((period) => (
          <option key={period} value={period}>
            {PAY_PERIOD_LABEL[period]}
          </option>
        ))}
      </SelectField>
      <Field
        label="Where you found it"
        name="source"
        required
        maxLength={200}
        placeholder="A friend who works there"
      />
      <Problem error={error} />
      <div className={styles.row}>
        <Button type="submit" size="sm" busy={pending}>
          Save figure
        </Button>
        <Button size="sm" variant="ghost" onClick={onDone}>
          Cancel
        </Button>
      </div>
    </form>
  );
}

function RemovePayNote({ noteId, source }: { noteId: number; source: string }) {
  const { pending, error, run } = useRun();
  return (
    <div>
      <Button
        size="sm"
        variant="ghost"
        busy={pending}
        onClick={() => run(() => removePayNoteAction(noteId))}
      >
        Remove<span className="visually-hidden"> the figure from {source}</span>
      </Button>
      <Problem error={error} />
    </div>
  );
}
