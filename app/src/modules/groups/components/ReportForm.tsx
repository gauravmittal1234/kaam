'use client';

import { useState, useTransition } from 'react';
import { reportAction } from '@/app/actions/groups';
import { Button, SelectField, TextAreaField } from '@/components/ui';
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

  if (done) {
    return (
      <div className={styles.panel} role="status" data-testid="report-sent">
        <span className={styles.small}>
          Reported. The group’s moderators and Rolish can see it. They are not told it was you.
        </span>
        <div className={styles.row}>
          <Button size="sm" variant="quiet" onClick={onClose}>
            Close
          </Button>
        </div>
      </div>
    );
  }
  const send = () =>
    startTransition(async () => {
      const result = await reportAction({
        kind,
        id,
        category,
        ...(details.trim() ? { details } : {}),
      });
      if (!result.ok) {
        setError(result.error);
        return;
      }
      setDone(true);
    });
  return (
    <div className={styles.panel} data-testid="report-form">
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
      <div className={styles.row}>
        <Button size="sm" variant="primary" busy={pending} disabled={!category} onClick={send}>
          Send report
        </Button>
        <Button size="sm" variant="quiet" onClick={onClose}>
          Cancel
        </Button>
      </div>
      <p role="alert" className={styles.formError} hidden={!error}>
        {error}
      </p>
    </div>
  );
}
