import type { ApplicationStage } from './constants';

/**
 * The one thing an application asks of the hiring team now, worked out from what is there:
 * its stage, who wrote last, its interviews and its offer. Words and a place to go, no advice.
 */

export interface ApplicationState {
  stage: ApplicationStage;
  /** The candidate wrote last and nobody has answered. */
  isUnanswered: boolean;
  /** The interview that is still going on, if any. */
  interview: 'none' | 'offered' | 'times_asked' | 'booked' | 'past';
  offer: 'none' | 'open' | 'accepted' | 'declined';
}

export interface NextMove {
  text: string;
  /** This needs the team, and is not just how things stand. */
  isYours: boolean;
  /** Absent when it is the candidate's turn, or when the card it points at has the button. */
  action?: { label: string; stage: ApplicationStage } | { label: string; href: string };
}

export function nextMove({ stage, isUnanswered, interview, offer }: ApplicationState): NextMove {
  if (stage === 'hired' || stage === 'not_moving_forward') {
    return {
      isYours: false,
      text: stage === 'hired' ? 'You hired them.' : 'You closed this application.',
    };
  }
  if (interview === 'times_asked') {
    return {
      isYours: true,
      text: 'They asked for other interview times.',
      action: { label: 'See what they asked for', href: '#interviews' },
    };
  }
  if (offer === 'accepted') {
    return {
      isYours: true,
      text: 'They accepted your offer. Send your letter or contract, then mark them as hired.',
      action: { label: 'Mark as hired', stage: 'hired' },
    };
  }
  if (isUnanswered) {
    return {
      isYours: true,
      text: 'Their last message has no answer yet.',
      action: { label: 'Reply', href: '#messages' },
    };
  }
  if (offer === 'declined') {
    return {
      isYours: true,
      text: 'They declined your offer.',
      action: { label: 'Go to the offer', href: '#offer' },
    };
  }
  if (offer === 'open') return { isYours: false, text: 'Your offer is with them.' };
  if (interview === 'offered') {
    return { isYours: false, text: 'They are choosing an interview time.' };
  }
  if (interview === 'booked') return { isYours: false, text: 'An interview is booked.' };
  if (stage === 'new') {
    return {
      isYours: true,
      text: 'New. Read what they sent and decide.',
      action: { label: 'Shortlist', stage: 'shortlisted' },
    };
  }
  if (interview === 'past' || stage === 'offer') {
    return {
      isYours: true,
      text: interview === 'past' ? 'The interview is over.' : 'No offer has been made here yet.',
      action: { label: 'Go to the offer', href: '#offer' },
    };
  }
  return {
    isYours: true,
    text: 'No interview is planned yet.',
    action: { label: 'Plan an interview', href: '#interviews' },
  };
}
