/** Shapes, limits and words for interviews. Safe to import from client components. */

export const FORMATS = ['video', 'phone', 'onsite'] as const;
export type InterviewFormat = (typeof FORMATS)[number];
export const FORMAT_LABEL: Record<InterviewFormat, string> = {
  video: 'Video call',
  phone: 'Phone call',
  onsite: 'In person',
};

export type InterviewStatus = 'proposed' | 'change_asked' | 'booked' | 'cancelled';
export type InterviewSource = 'rolish' | 'outside';

/** What the candidate says of an interview that is over. */
export const OUTCOMES = ['moved_on', 'waiting', 'not_a_fit'] as const;
export type InterviewOutcome = (typeof OUTCOMES)[number];
export const OUTCOME_LABEL: Record<InterviewOutcome, string> = {
  moved_on: 'Moved on',
  waiting: 'Waiting',
  not_a_fit: 'Not a fit',
};

export const DURATIONS = [15, 30, 45, 60, 90, 120, 180] as const;
/** What a candidate may type for one arranged elsewhere: up to a full day of rounds. */
export const OUTSIDE_DURATIONS = [...DURATIONS, 240, 300, 360, 420, 480] as const;
export const durationText = (minutes: number): string =>
  minutes < 60
    ? `${minutes} minutes`
    : minutes % 60 === 0
      ? `${minutes / 60} hour${minutes === 60 ? '' : 's'}`
      : `${Math.floor(minutes / 60)} hour${minutes < 120 ? '' : 's'} ${minutes % 60} minutes`;

export const MAX_SLOTS = 5;
export const MIN_NOTICE_MINUTES = 60;
export const MAX_DAYS_AHEAD = 90;
/** Times a team may offer afresh for one interview. */
export const MAX_ROUNDS = 20;
export const MAX_PER_APPLICATION = 30;
export const OUTSIDE_PER_CANDIDATE = 200;
export const PLACE_LIMIT = 500;
export const ATTENDEES_LIMIT = 500;
export const NOTE_LIMIT = 1000;
export const CHANGE_NOTE_LIMIT = 500;

export interface InterviewSlot {
  id: number;
  startsAt: Date;
  isPast: boolean;
}

/** A time the team has given away, or has on offer to somebody. India's clock, to the minute. */
export interface TeamBusy {
  interviewId: number;
  applicationId: number;
  kind: 'booked' | 'offered';
  /** "2026-12-28T10:30". */
  from: string;
  to: string;
  candidateName: string;
  roleTitle: string;
  organiserName: string | null;
  /** Arranged by whoever is asking. */
  isYours: boolean;
}

/** What of the team's a time runs into. Clock texts of one length, so they sort as time does. */
export const clashesWith = (from: string, to: string, busy: TeamBusy[]): TeamBusy[] =>
  busy.filter((each) => each.from < to && each.to > from);

/** What both sides see. Text fields are typed by people: show as text only. */
export interface Interview {
  id: number;
  source: InterviewSource;
  status: InterviewStatus;
  applicationId: number | null;
  companyName: string;
  roleTitle: string;
  format: InterviewFormat;
  place: string;
  attendees: string;
  note: string;
  durationMinutes: number;
  /** The times on offer, earliest first. Empty unless the status is 'proposed'. */
  slots: InterviewSlot[];
  startsAt: Date | null;
  endsAt: Date | null;
  /** What the candidate wrote when they asked for other times. */
  changeNote: string;
  cancelledBy: 'hiring' | 'candidate' | null;
  hasStarted: boolean;
  /** Booked, and between a day before it starts and its end. */
  canBeRecorded?: boolean;
  /** The last booked time that no longer stands, while no newer one is booked. */
  givenUp: { startsAt: Date; endsAt: Date } | null;
}
export interface OwnInterview extends Interview {
  /** Null: a company that is not on Rolish. */
  companyId: number | null;
  pitchId: number | null;
  /** Rolish has not finished reviewing the company: nothing can be accepted and no link is given. */
  isOnHold: boolean;
  /** What they said of it once it was over, and when. */
  outcome?: InterviewOutcome | null;
  outcomeAt?: Date | null;
}
export interface TeamInterview extends Interview {
  candidateName: string;
  organiserName: string | null;
}
