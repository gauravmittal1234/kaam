'use client';

import { useState } from 'react';
import { Button, Drawer } from '@/components/ui';
import { JobFields, SchoolFields } from './ProfileFields';
import type { ProfileDraft } from './use-profile-draft';
import styles from './form.module.css';

/** One job or school of a draft, in a drawer. What is typed is kept at once; Done closes it. */
export function EntryDrawer({
  draft,
  entry,
  onClose,
  onDone,
  onRemove,
}: {
  draft: ProfileDraft;
  /** The job or school that is open. */
  entry: string | null;
  onClose: () => void;
  /** Done was pressed, not only the drawer closed. */
  onDone?: (entry: string) => void;
  /** Where taking it away can be taken back. True: dealt with here, and the draft keeps it. */
  onRemove?: (entry: string) => boolean;
}) {
  // What it showed last, while it slides away.
  const [last, setLast] = useState(entry);
  if (entry && entry !== last) setLast(entry);
  const jobAt = draft.jobs.findIndex((it) => it.uid === last);
  const job = draft.jobs[jobAt];
  const school = draft.schools.find((it) => it.uid === last);
  return (
    <Drawer
      title={job ? job.title || 'A job' : school?.institution || 'Education'}
      isOpen={entry !== null && Boolean(job ?? school)}
      onClose={onClose}
      actions={
        <>
          <Button
            variant="primary"
            onClick={() => {
              onClose();
              if (last) onDone?.(last);
            }}
          >
            Done
          </Button>
          <Button
            variant="ghost"
            className={styles.push}
            onClick={() => {
              onClose();
              if (last && onRemove?.(last)) return;
              if (job) draft.removeJob(job.uid);
              if (school) draft.removeSchool(school.uid);
            }}
          >
            {job ? 'Remove this job' : 'Remove'}
          </Button>
        </>
      }
    >
      {job ? <JobFields draft={draft} job={job} at={jobAt + 1} /> : null}
      {school ? <SchoolFields draft={draft} school={school} /> : null}
    </Drawer>
  );
}
