'use client';

import { useId, useState } from 'react';
import { reportProblemAction } from '@/app/actions/insiders';
import { Button, Dialog, SelectField, TextAreaField } from '@/components/ui';
import { COMMENT_MAX, REPORT_CATEGORIES, REPORT_CATEGORY_LABEL } from '../constants';
import styles from './insiders.module.css';
import { useRun } from './use-run';

/** Tell Rolish about the other person. They are not told. */
export function ReportForm(subject: { insiderId: number } | { sessionId: number }) {
  const [isOpen, setOpen] = useState(false);
  const [isSent, setSent] = useState(false);
  const id = useId();
  const { pending, error, run } = useRun();
  if (isSent) {
    return (
      <p className={styles.done} role="status">
        Your report was sent. A person at Rolish will read it.
      </p>
    );
  }
  return (
    <>
      <Button variant="ghost" size="sm" aria-haspopup="dialog" onClick={() => setOpen(true)}>
        Report a problem
      </Button>
      <Dialog
        isOpen={isOpen}
        onClose={() => setOpen(false)}
        isLocked={pending}
        title="Report a problem"
        size="small"
        actions={
          <Button type="submit" form={id} variant="primary" busy={pending}>
            Send report
          </Button>
        }
      >
        <form
          id={id}
          className={styles.form}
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
        </form>
      </Dialog>
    </>
  );
}
