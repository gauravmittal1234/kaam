'use client';

import { useState } from 'react';
import { answerInvitationAction, reportInvitationAction } from '@/app/actions/people';
import { ConfirmButton, Problem, useRun } from '@/components/forms';
import { Button, Dialog, useToast } from '@/components/ui';
import { shownName } from '@/lib/shown-name';
import { REPORT_LABEL, REPORT_REASONS, type ReportReason } from '../types';
import styles from './be-found.module.css';

/** Yes or no. What each one does is said before it is pressed. */
export function AnswerInvitation({
  invitationId,
  companyName,
}: {
  invitationId: number;
  companyName: string;
}) {
  const toast = useToast();
  const { pending, error, run } = useRun();
  return (
    <div className={styles.ask}>
      <p>
        Yes shows {shownName(companyName)} your name and opens this conversation. It is not an
        application. No tells them only that, never who you are.
      </p>
      <div className={styles.answers}>
        <Button
          variant="primary"
          busy={pending}
          data-testid="invitation-yes"
          onClick={() =>
            run(
              () => answerInvitationAction(invitationId, 'yes'),
              () => toast(`${shownName(companyName)} can see your name now. Write to them here.`),
            )
          }
        >
          Yes, let’s talk
        </Button>
        <ConfirmButton
          label="No, thank you"
          title="Say no to this invitation?"
          question={`${shownName(companyName)} sees only that the answer was no. They cannot ask you again about this role.`}
          confirmLabel="Say no"
          variant="outline"
          size="md"
          action={() => answerInvitationAction(invitationId, 'no')}
        />
        <ReportInvitation invitationId={invitationId} companyName={companyName} />
      </div>
      <Problem error={error} />
    </div>
  );
}

export function ReportInvitation({
  invitationId,
  companyName,
}: {
  invitationId: number;
  companyName: string;
}) {
  const toast = useToast();
  const [isOpen, setOpen] = useState(false);
  const [reason, setReason] = useState<ReportReason | null>(null);
  const { pending, error, run } = useRun();
  return (
    <>
      <Button size="sm" variant="quiet" aria-haspopup="dialog" onClick={() => setOpen(true)}>
        Report
      </Button>
      <Dialog
        title="What is wrong with it?"
        size="small"
        isOpen={isOpen}
        isLocked={pending}
        onClose={() => setOpen(false)}
        actions={
          <>
            <Button
              variant="danger"
              busy={pending}
              disabled={reason === null}
              onClick={() =>
                run(
                  () => reportInvitationAction(invitationId, reason),
                  () => {
                    setOpen(false);
                    toast('Reported. This company can no longer find you.');
                  },
                )
              }
            >
              Report it
            </Button>
            <Button variant="quiet" disabled={pending} onClick={() => setOpen(false)}>
              Go back
            </Button>
          </>
        }
      >
        <fieldset className={styles.reasons}>
          <legend className="visually-hidden">Reason</legend>
          {REPORT_REASONS.map((each) => (
            <label key={each}>
              <input
                type="radio"
                name="reason"
                checked={reason === each}
                onChange={() => setReason(each)}
              />
              {REPORT_LABEL[each]}
            </label>
          ))}
        </fieldset>
        <p>
          A person at Rolish reads the invitation. {shownName(companyName)} is not told about it,
          and is hidden from you from now on.
        </p>
        <Problem error={error} />
      </Dialog>
    </>
  );
}
