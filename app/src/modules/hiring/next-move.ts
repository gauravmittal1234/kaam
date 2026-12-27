import { APPLICATION_STAGES, type ApplicationStage } from './constants';

/**
 * Whose turn an application is, decided in one place. `needsOf` says what it asks of the hiring
 * team, from its stage, who wrote last, its interviews and its offer. The home, the list, the
 * badges and the one next thing on the application's own page all come from it, so none of them
 * can say something the others do not.
 */

export const INTERVIEW_STATES = ['none', 'offered', 'times_asked', 'booked', 'past'] as const;
/** `settled`: they declined, and the team has written to them since. */
export const OFFER_STATES = ['none', 'open', 'accepted', 'declined', 'settled'] as const;

export interface ApplicationState {
  stage: ApplicationStage;
  /** The candidate wrote last and nobody has answered. */
  isUnanswered: boolean;
  /** Of several interviews, the one that asks for something decides. */
  interview: (typeof INTERVIEW_STATES)[number];
  /** The offer that stands, else the newest one. */
  offer: (typeof OFFER_STATES)[number];
}

/** Why an application needs the team, most pressing first. */
export const NEED_KINDS = [
  'times_asked',
  'offer_accepted',
  'offer_declined',
  'unanswered_message',
  'interview_over',
  'new_application',
  'offer_to_make',
  'interview_to_plan',
] as const;
export type NeedKind = (typeof NEED_KINDS)[number];

/** Everything the application asks of the team now, most pressing first. Empty: nothing. */
export function needsOf({ stage, isUnanswered, interview, offer }: ApplicationState): NeedKind[] {
  if (stage === 'hired' || stage === 'not_moving_forward') return [];
  const needs: NeedKind[] = [];
  if (interview === 'times_asked') needs.push('times_asked');
  if (offer === 'accepted') needs.push('offer_accepted');
  if (offer === 'declined') needs.push('offer_declined');
  if (isUnanswered) needs.push('unanswered_message');
  // Does the stage ask for a step too? Not while something is with the candidate, and not
  // while something they did is still to be dealt with: only a new one is decided either way.
  const isWithThem =
    offer === 'open' || offer === 'settled' || interview === 'offered' || interview === 'booked';
  const isOnlyMessage = needs.every((need) => need === 'unanswered_message');
  if (isWithThem || !isOnlyMessage) return needs;
  if (stage === 'new') return [...needs, 'new_application'];
  if (needs.length > 0) return needs;
  if (stage === 'offer') return ['offer_to_make'];
  return [interview === 'past' ? 'interview_over' : 'interview_to_plan'];
}

export interface NextMove {
  text: string;
  /** This needs the team, and is not just how things stand. */
  isYours: boolean;
  /** Absent when it is the candidate's turn. */
  action?: { label: string; stage: ApplicationStage } | { label: string; href: string };
}

const MOVE: Record<NeedKind, Omit<NextMove, 'isYours'>> = {
  times_asked: {
    text: 'They asked for other interview times.',
    action: { label: 'See what they asked for', href: '#interviews' },
  },
  offer_accepted: {
    text: 'They accepted your offer. Send your letter or contract, then mark them as hired.',
    action: { label: 'Mark as hired', stage: 'hired' },
  },
  offer_declined: {
    text: 'They declined your offer.',
    action: { label: 'Go to the offer', href: '#offer' },
  },
  unanswered_message: {
    text: 'Their last message has no answer yet.',
    action: { label: 'Reply', href: '#messages' },
  },
  interview_over: {
    text: 'The interview is over.',
    action: { label: 'Go to the offer', href: '#offer' },
  },
  new_application: {
    text: 'New. Read what they sent and decide.',
    action: { label: 'Shortlist', stage: 'shortlisted' },
  },
  offer_to_make: {
    text: 'No offer is with them yet.',
    action: { label: 'Go to the offer', href: '#offer' },
  },
  interview_to_plan: {
    text: 'No interview is planned yet.',
    action: { label: 'Plan interview', href: '#interviews' },
  },
};

/** The one thing to do now, or how things stand. Words and a place to go, no advice. */
export function nextMove(state: ApplicationState): NextMove {
  const [need] = needsOf(state);
  if (need) return { isYours: true, ...MOVE[need] };
  return { isYours: false, text: standing(state) };
}

function standing({ stage, interview, offer }: ApplicationState): string {
  if (stage === 'hired') return 'You hired them.';
  if (stage === 'not_moving_forward') return 'You are not moving forward with them.';
  if (offer === 'open') return 'Your offer is with them.';
  if (interview === 'offered') return 'They are choosing an interview time.';
  if (interview === 'booked') return 'An interview is booked.';
  return 'They declined your offer, and you have written to them since.';
}

/** Every state there can be: few enough to ask the rule about each. */
export const ALL_STATES: ApplicationState[] = APPLICATION_STAGES.flatMap((stage) =>
  INTERVIEW_STATES.flatMap((interview) =>
    OFFER_STATES.flatMap((offer) =>
      [false, true].map((isUnanswered) => ({ stage, interview, offer, isUnanswered })),
    ),
  ),
);

/** One state as text, written the same way by the database (`STATE_KEY` in the queries). */
export const stateKey = ({ stage, interview, offer, isUnanswered }: ApplicationState): string =>
  [stage, interview, offer, isUnanswered].join(':');
