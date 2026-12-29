'use client';

import { useRouter } from 'next/navigation';
import { useTransition } from 'react';
import { discardResumeAction } from '@/app/actions/profile';
import { MessagePage } from '@/components/forms/MessagePage';
import { reach } from '@/components/forms';
import { Button, ButtonLink, useToast } from '@/components/ui';
import styles from './intake.module.css';

const COPY = {
  unreadable: {
    title: 'We could not read that resume',
    pdf: 'The file had no text we could read. That happens with scanned pages, photos, and locked or damaged PDFs.',
    docx: 'The words in that Word file did not look like a resume.',
    text: 'The text you pasted did not look like a resume.',
    next: 'Try a different file, paste the text instead, or type your profile in.',
  },
  failed: {
    title: 'Reading your resume did not work',
    pdf: 'Something went wrong on our side while reading it. Your file was fine as far as we know.',
    docx: 'Something went wrong on our side while reading it. Your file was fine as far as we know.',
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
  source: 'pdf' | 'docx' | 'text';
}) {
  const router = useRouter();
  const [pending, start] = useTransition();
  const toast = useToast();
  const copy = COPY[kind];
  return (
    <MessagePage
      title={copy.title}
      icon="alert"
      action={
        <div className={styles.actions}>
          <Button
            variant="primary"
            busy={pending}
            onClick={() =>
              start(async () => {
                const result = await reach(discardResumeAction);
                if (!result.ok) toast(result.error);
                else router.refresh();
              })
            }
          >
            {kind === 'failed' ? 'Try again' : 'Try another resume'}
          </Button>
          <ButtonLink href="/onboarding/manual">Fill it in myself</ButtonLink>
        </div>
      }
    >
      <div role="alert">
        <b className={styles.why}>{copy[source]}</b> {copy.next}
      </div>
    </MessagePage>
  );
}
