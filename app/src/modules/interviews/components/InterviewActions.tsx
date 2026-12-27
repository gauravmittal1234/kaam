'use client';

import {
  cancelInterviewAction,
  cancelInterviewAsHiringAction,
  removeOutsideInterviewAction,
} from '@/app/actions/interviews';
import { ConfirmButton } from '@/components/forms';

export function CancelInterview({
  interviewId,
  side,
}: {
  interviewId: number;
  side: 'hiring' | 'candidate';
}) {
  return (
    <ConfirmButton
      variant="ghost"
      label="Cancel interview"
      question={`Cancel this interview? ${side === 'hiring' ? 'The candidate' : 'The hiring team'} is told. This can’t be undone, but another can be arranged.`}
      confirmLabel="Yes, cancel it"
      keepLabel="Keep it"
      isDestructive
      action={() =>
        side === 'hiring'
          ? cancelInterviewAsHiringAction(interviewId)
          : cancelInterviewAction(interviewId)
      }
    />
  );
}

export function RemoveOutsideInterview({ interviewId }: { interviewId: number }) {
  return (
    <ConfirmButton
      variant="ghost"
      label="Remove"
      question="Remove this interview from your list?"
      confirmLabel="Yes, remove it"
      keepLabel="Keep it"
      isDestructive
      action={() => removeOutsideInterviewAction(interviewId)}
    />
  );
}
