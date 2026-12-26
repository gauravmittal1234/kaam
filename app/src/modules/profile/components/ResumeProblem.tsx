'use client';

import { useRouter } from 'next/navigation';
import { useTransition } from 'react';
import { discardResumeAction } from '@/app/actions/profile';
import { Button, ButtonLink, Card, CardHeader, Icon } from '@/components/ui';
import styles from './profile.module.css';

const COPY = {
  unreadable: {
    title: 'We could not read that resume',
    pdf: 'The file had no text we could read. That happens with scanned pages, photos, and locked or damaged PDFs.',
    text: 'The text you pasted did not look like a resume.',
    next: 'Try a different file, paste the text instead, or type your profile in.',
  },
  failed: {
    title: 'Reading your resume did not work',
    pdf: 'Something went wrong on our side while reading it. Your file was fine as far as we know.',
    text: 'Something went wrong on our side while reading it.',
    next: 'Try again in a minute, or type your profile in.',
  },
} as const;

/** The resume could not be turned into a profile. Says why, and offers both ways forward. */
export function ResumeProblem({
  kind,
  source,
}: {
  kind: 'unreadable' | 'failed';
  source: 'pdf' | 'text';
}) {
  const router = useRouter();
  const [pending, start] = useTransition();
  const copy = COPY[kind];
  return (
    <div className={styles.narrowCol}>
      <Card>
        <CardHeader level={1} title={copy.title} />
        <div className={styles.section}>
          <div className={styles.notice} role="alert">
            <Icon name="alert" />
            <div>
              <b>{copy[source]}</b>
              {copy.next}
            </div>
          </div>
          <div className={styles.actionsRow}>
            <Button
              variant="primary"
              busy={pending}
              onClick={() =>
                start(async () => {
                  await discardResumeAction();
                  router.refresh();
                })
              }
            >
              {kind === 'failed' ? 'Try again' : 'Try another resume'}
            </Button>
            <ButtonLink href="/onboarding/manual" variant="quiet">
              Fill it in myself
            </ButtonLink>
          </div>
        </div>
      </Card>
    </div>
  );
}
