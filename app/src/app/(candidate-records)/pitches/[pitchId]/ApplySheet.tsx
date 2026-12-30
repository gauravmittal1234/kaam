'use client';

import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { applyThroughRolishAction } from '@/app/actions/applications';
import { Problem, useRun } from '@/components/forms';
import { ShareFacts, useShareFacts, type ShareStart } from '@/components/forms/ShareFacts';
import { Button, Dialog, Icon } from '@/components/ui';
import { shownName } from '@/lib/shown-name';
import {
  AnswerFields,
  answerFieldId,
  useAnswers,
  type AskedQuestion,
} from '@/modules/hiring/components/AnswerFields';
import { UnopenedNote, useWorkspace } from '@/modules/pitch/components/Workspace';
import styles from './apply-sheet.module.css';

/**
 * "Apply through Rolish", from the page where the pitch is read: who sees it, then one press.
 * What goes is what was on the screen when this opened, named by its fingerprint.
 */
export function ApplyButton({
  pitchId,
  fingerprint,
  companyName,
  companyDomain,
  isCompanyReviewed,
  hasVoiceIntro,
  share: start,
  questions,
  unchecked,
  isChecking = false,
}: {
  pitchId: number;
  fingerprint: string;
  companyName: string;
  companyDomain: string | null;
  isCompanyReviewed: boolean;
  hasVoiceIntro: boolean;
  /** Where the ticks of "Also share" start. */
  share: ShareStart;
  /** What the role asks, with what their own profile says to it. */
  questions: AskedQuestion[];
  /** "2 sentences not checked", where there are any. */
  unchecked: string | null;
  isChecking?: boolean;
}) {
  const router = useRouter();
  const { pending, error, run, setError } = useRun();
  const isEditing = useWorkspace().editing.length > 0;
  const [isOpen, setIsOpen] = useState(false);
  const [seen, setSeen] = useState(fingerprint);
  const share = useShareFacts(start);
  const answers = useAnswers(questions);
  const isChanged = seen !== fingerprint;
  const close = () => {
    setIsOpen(false);
    setError(null);
  };
  return (
    <div className={styles.act}>
      <Button
        variant="primary"
        aria-haspopup="dialog"
        disabled={isEditing || isChecking}
        data-testid="apply-open"
        onClick={() => {
          setSeen(fingerprint);
          setIsOpen(true);
        }}
      >
        Apply through Rolish
      </Button>
      {isEditing ? <p className={styles.small}>Save or drop your edit first.</p> : null}
      <Dialog
        title={`Apply to ${shownName(companyName)}?`}
        isOpen={isOpen}
        isLocked={pending}
        onClose={close}
        actions={
          <>
            <Button
              variant="primary"
              busy={pending}
              disabled={isChanged}
              data-testid="apply-through-rolish"
              onClick={() => {
                const missing = answers.firstMissing();
                if (missing) {
                  setError(null);
                  document.getElementById(answerFieldId(missing.id))?.focus();
                  return;
                }
                if (share.problem) {
                  setError(share.problem);
                  return;
                }
                run(
                  () => applyThroughRolishAction(pitchId, seen, share.facts, answers.all),
                  () => router.push(`/apply/${pitchId}`),
                );
              }}
            >
              Apply now
            </Button>
            <Button variant="quiet" data-autofocus disabled={pending} onClick={close}>
              Go back
            </Button>
          </>
        }
      >
        <div className={styles.sheet}>
          {questions.length > 0 ? (
            <AnswerFields questions={questions} answers={answers} companyName={companyName} />
          ) : null}
          <ul className={styles.facts} aria-label="Who sees this">
            <li>
              <Icon name="people" size="sm" />
              <span>
                It goes to people at {shownName(companyName)} whose work email
                {companyDomain ? ` at ${companyDomain}` : ''} is checked.
                {isCompanyReviewed ? '' : ' Rolish has not reviewed this company.'}
              </span>
            </li>
            <li>
              <Icon name="file" size="sm" />
              <span>
                They see your name, your message, the case study and the resume
                {hasVoiceIntro ? ', and can play your voice intro' : ''}.
              </span>
            </li>
            <li>
              <Icon name="lock" size="sm" />
              <span>
                Not your pay, your other applications, your matches or your contact details. No
                email is sent.
              </span>
            </li>
          </ul>
          <ShareFacts share={share} companyName={companyName} />
          <UnopenedNote onOpen={close} unchecked={unchecked} />
          {isChanged && !pending && !error ? (
            <p role="alert" className={styles.warn}>
              This pitch changed just now. Go back and read it again before you apply.
            </p>
          ) : null}
          <Problem error={error} />
        </div>
      </Dialog>
    </div>
  );
}
