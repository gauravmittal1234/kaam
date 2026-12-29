'use client';

import { useId, useState, type FormEvent } from 'react';
import { addPayNoteAction, removePayNoteAction } from '@/app/actions/pay';
import { Problem, useRun } from '@/components/forms';
import { Button, Field, Icon, SelectField } from '@/components/ui';
import { payProblem, payReadBack, readPay } from '@/lib/pay-figures';
import { PAY_PERIOD_LABEL, PAY_PERIODS, type PayPeriod } from '../types';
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
  const { pending, error, run, setError } = useRun();
  const [period, setPeriod] = useState<PayPeriod>('year');
  const [from, setFrom] = useState('');
  const [to, setTo] = useState('');
  const isYear = period === 'year';
  const figure = {
    before: '₹',
    after: isYear ? 'lakh' : undefined,
    inputMode: isYear ? ('decimal' as const) : ('numeric' as const),
    autoComplete: 'off',
    maxLength: 16,
  };
  const submit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const low = readPay(period, from);
    const high = readPay(period, to);
    const problem = payProblem(period, low) ?? payProblem(period, high);
    if (problem) return setError(problem);
    run(
      () =>
        addPayNoteAction(roleId, {
          lowInr: low ?? high,
          highInr: high ?? low,
          period,
          source: form.get('source'),
        }),
      onDone,
    );
  };
  return (
    <form className={styles.form} onSubmit={submit} aria-label="Add a figure you found">
      <div className={styles.pair}>
        <Field
          {...figure}
          label="From"
          name="low"
          required
          value={from}
          onChange={(event) => setFrom(event.target.value)}
          hint={payReadBack(period, from)}
        />
        <Field
          {...figure}
          label="To, if a range"
          name="high"
          value={to}
          onChange={(event) => setTo(event.target.value)}
          hint={to.trim() ? payReadBack(period, to) : 'Leave empty for one figure'}
        />
      </div>
      <SelectField
        label="For"
        name="period"
        value={period}
        onChange={(event) => setPeriod(event.target.value as PayPeriod)}
      >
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
