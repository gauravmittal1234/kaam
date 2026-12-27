'use client';

import { useState, useTransition } from 'react';
import { reportAction } from '@/app/actions/groups';
import { reach } from '@/components/forms';
import { Button, Dialog, SelectField, SuccessMark, TextAreaField } from '@/components/ui';
import {
  REPORT_CATEGORIES,
  REPORT_CATEGORY,
  REPORT_DETAILS_MAX,
  type ReportCategory,
} from '../constants';
import styles from './groups.module.css';

/** Report a post, a comment or a member, with a reason. The person reported is not told who reported. */
export function ReportForm({
  kind,
  id,
  onClose,
}: {
  kind: 'post' | 'comment' | 'member';
  id: number;
  onClose: () => void;
}) {
  const [category, setCategory] = useState<ReportCategory | ''>('');
  const [details, setDetails] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState(false);
  const [pending, startTransition] = useTransition();

  const send = () =>
    startTransition(async () => {
      const result = await reach(() =>
        reportAction({
          kind,
          id,
          category,
          ...(details.trim() ? { details } : {}),
        }),
      );
      if (!result.ok) {
        setError(result.error);
        return;
      }
      setDone(true);
    });
  if (done) {
    return (
      <Dialog
        isOpen
        onClose={onClose}
        size="small"
        title="Reported"
        actions={<Button onClick={onClose}>Close</Button>}
      >
        <div className={styles.sent} role="status" data-testid="report-sent">
          <SuccessMark />
          <p>The group’s moderators and Rolish can see it. They are not told it was you.</p>
        </div>
      </Dialog>
    );
  }
  return (
    <Dialog
      isOpen
      onClose={onClose}
      isLocked={pending}
      title={`Report this ${kind}`}
      actions={
        <>
          <Button variant="primary" busy={pending} disabled={!category} onClick={send}>
            Send report
          </Button>
          <Button variant="quiet" onClick={onClose}>
            Cancel
          </Button>
        </>
      }
    >
      <div className={styles.form} data-testid="report-form">
        <SelectField
          name={`report-${kind}-${id}`}
          label="What is wrong?"
          value={category}
          onChange={(event) => setCategory(event.target.value as ReportCategory | '')}
        >
          <option value="">Choose a reason</option>
          {REPORT_CATEGORIES.map((value) => (
            <option key={value} value={value}>
              {REPORT_CATEGORY[value].label}
            </option>
          ))}
        </SelectField>
        <TextAreaField
          name={`report-details-${kind}-${id}`}
          label="Anything to add (optional)"
          rows={2}
          maxLength={REPORT_DETAILS_MAX}
          value={details}
          onChange={(event) => setDetails(event.target.value)}
        />
        <p className={styles.small}>They are not told who reported it.</p>
        <p role="alert" className={styles.formError} hidden={!error}>
          {error}
        </p>
      </div>
    </Dialog>
  );
}
