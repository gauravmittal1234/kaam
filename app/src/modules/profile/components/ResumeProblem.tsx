'use client';

import { useRouter } from 'next/navigation';
import { useState, useTransition } from 'react';
import { retryResumeAction } from '@/app/actions/profile';
import { MessagePage } from '@/components/forms/MessagePage';
import { Problem, reach } from '@/components/forms';
import { Button, ButtonLink } from '@/components/ui';
import { WayIn } from './WayIn';
import styles from './intake.module.css';

const FINE =
  'Something went wrong on our side while reading it. Your file was fine as far as we know.';
const SPENT = 'Rolish has reached its limit of AI work for today.';
const COPY = {
  unreadable: {
    title: 'We could not read that resume',
    pdf: 'The file had no text we could read. That happens with scanned pages, photos, and locked or damaged PDFs.',
    docx: 'The words in that Word file did not look like a resume.',
    text: 'The text you pasted did not look like a resume.',
    next: 'Reading the same one again would not help. Give it to us another way.',
  },
  failed: {
    title: 'Reading your resume did not work',
    pdf: FINE,
    docx: FINE,
    text: 'Something went wrong on our side while reading it.',
    next: 'We kept it, so you can try again without adding it again.',
  },
  spent: {
    title: 'Rolish has read enough for today',
    pdf: SPENT,
    docx: SPENT,
    text: SPENT,
    next: 'We kept your resume: come back tomorrow and press Try again. Or fill it in yourself now.',
  },
} as const;

/** Another kind of file than the one that did not work. */
const OTHER_FILE = {
  pdf: { title: 'Try a Word file', about: 'The same resume as .docx' },
  docx: { title: 'Try a PDF', about: 'The same resume, saved as a PDF' },
  text: { title: 'Try a file', about: 'PDF or Word (.docx)' },
} as const;

/**
 * The resume could not be turned into a profile. Says why, reads the same one again where that
 * can help, and offers every other way. What they gave is kept until another one takes its place.
 */
export function ResumeProblem({
  kind,
  source,
}: {
  /** spent: the day's AI work is used up, for everybody. */
  kind: 'unreadable' | 'failed' | 'spent';
  source: 'pdf' | 'docx' | 'text';
}) {
  const router = useRouter();
  const [pending, start] = useTransition();
  const [error, setError] = useState<string | null>(null);
  const copy = COPY[kind];
  return (
    <MessagePage
      title={copy.title}
      icon="alert"
      action={
        <div className={styles.recover}>
          {kind !== 'unreadable' ? (
            <Button
              variant="primary"
              busy={pending}
              onClick={() =>
                start(async () => {
                  setError(null);
                  const result = await reach(retryResumeAction);
                  if (!result.ok) setError(result.error);
                  else router.refresh();
                })
              }
            >
              Try again
            </Button>
          ) : (
            <ButtonLink href="/onboarding?way=file" variant="primary">
              Try another resume
            </ButtonLink>
          )}
          <Problem error={error} />
          <div className={styles.others} role="group" aria-label="Other ways to go on">
            <WayIn
              href="/onboarding?way=paste"
              icon="copy"
              title={source === 'text' ? 'Paste it once more' : 'Paste the text'}
              about="From any document"
            />
            {kind !== 'unreadable' || source !== 'text' ? (
              <WayIn href="/onboarding?way=file" icon="upload" {...OTHER_FILE[source]} />
            ) : null}
            <WayIn
              href="/onboarding/manual"
              icon="edit"
              title="Fill it in myself"
              about="Four short questions"
            />
          </div>
        </div>
      }
    >
      <div role="alert">
        <b className={styles.why}>{copy[source]}</b> {copy.next}
      </div>
    </MessagePage>
  );
}
