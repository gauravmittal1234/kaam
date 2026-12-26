'use client';

import { useState, type FormEvent } from 'react';
import { addPayNoteAction, removePayNoteAction } from '@/app/actions/pay';
import { Problem, RupeeField, useRun } from '@/components/forms';
import { Button, Field, SelectField } from '@/components/ui';
import { parseRupees } from '@/lib/rupees';
import { PAY_PERIOD_LABEL, PAY_PERIODS } from '../types';
import styles from './pay.module.css';

export function AddPayNote({ roleId }: { roleId: number }) {
  const { pending, error, run } = useRun();
  const [isOpen, setIsOpen] = useState(false);
  if (!isOpen) {
    return (
      <div>
        <Button size="sm" onClick={() => setIsOpen(true)}>
          Add a figure you found
        </Button>
      </div>
    );
  }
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
      () => setIsOpen(false),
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
        <Button type="submit" size="sm" variant="primary" busy={pending}>
          Save figure
        </Button>
        <Button size="sm" variant="quiet" onClick={() => setIsOpen(false)}>
          Cancel
        </Button>
      </div>
    </form>
  );
}

export function RemovePayNote({ noteId, source }: { noteId: number; source: string }) {
  const { pending, error, run } = useRun();
  return (
    <div>
      <Button
        size="sm"
        variant="quiet"
        busy={pending}
        onClick={() => run(() => removePayNoteAction(noteId))}
      >
        Remove<span className="visually-hidden"> the figure from {source}</span>
      </Button>
      <Problem error={error} />
    </div>
  );
}
