'use client';

import { useState } from 'react';
import { reportProblemAction } from '@/app/actions/insiders';
import { Button, SelectField, TextAreaField } from '@/components/ui';
import { COMMENT_MAX, REPORT_CATEGORIES, REPORT_CATEGORY_LABEL } from '../constants';
import styles from './insiders.module.css';
import { useRun } from './use-run';

/** Tell Rolish about the other person. They are not told. */
export function ReportForm(subject: { insiderId: number } | { sessionId: number }) {
  const [isOpen, setOpen] = useState(false);
  const [isSent, setSent] = useState(false);
  const { pending, error, run } = useRun();
  if (isSent) {
    return (
      <p className={styles.done} role="status">
        Your report was sent. A person at Rolish will read it.
      </p>
    );
  }
  if (!isOpen) {
    return (
      <div>
        <Button variant="ghost" size="sm" className={styles.flush} onClick={() => setOpen(true)}>
          Report a problem
        </Button>
      </div>
    );
  }
  return (
    <form
      className={styles.panel}
      onSubmit={(event) => {
        event.preventDefault();
        const form = new FormData(event.currentTarget);
        run(
          () =>
            reportProblemAction({
              ...subject,
              category: form.get('category'),
              details: form.get('details'),
            }),
          () => setSent(true),
        );
      }}
    >
      <SelectField label="What is wrong?" name="category" defaultValue="" required>
        <option value="" disabled>
          Pick one
        </option>
        {REPORT_CATEGORIES.map((category) => (
          <option key={category} value={category}>
            {REPORT_CATEGORY_LABEL[category]}
          </option>
        ))}
      </SelectField>
      <TextAreaField
        label="What happened?"
        name="details"
        rows={3}
        maxLength={COMMENT_MAX}
        hint="Only Rolish reads this. The other person is not told that you reported them."
      />
      {error ? (
        <p className={styles.error} role="alert">
          {error}
        </p>
      ) : null}
      <div className={styles.row}>
        <Button type="submit" size="sm" busy={pending}>
          Send report
        </Button>
        <Button variant="ghost" size="sm" onClick={() => setOpen(false)}>
          Close
        </Button>
      </div>
    </form>
  );
}
