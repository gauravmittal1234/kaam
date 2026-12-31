import type { Engagement } from '@/lib/engagement';
import type { ShownVouch } from '@/modules/growth';

/** Words, limits and shapes for being found and being invited. Safe in client components. */

/** Everything a hiring team sees of a person before they say yes. */
export interface PersonCard {
  /** Their latest job, in plain words. Never as they typed it. */
  title: string;
  family: string | null;
  /** Every kind of work on their profile. */
  families: string[];
  level: number | null;
  /** Full years worked. Null: a job on the profile has no dates. */
  years: number | null;
  /** A big city, else a state or a country: `knownPlaceOf`. Or nothing. */
  city: string | null;
  /** Other places they said they would work in. */
  places: string[];
  isOpenToRemote: boolean;
  engagements: Engagement[];
  /** Null: not shared, or not on their preferences. */
  noticeDays: number | null;
  skills: string[];
  jobs: { title: string; isNow: boolean; years: number | null }[];
  /** What teams that said no to them saw, where they chose to show it. Left out: none. */
  vouches?: ShownVouch[];
}

export type FitTopic = 'work' | 'level' | 'years' | 'skills' | 'place' | 'kind';
export interface FitLine {
  topic: FitTopic;
  /** yes: the profile shows it. no: it shows something else. unknown: it does not say. */
  answer: 'yes' | 'no' | 'unknown';
  text: string;
}
export interface Fit {
  lines: FitLine[];
  /** The role's skills, each with whether the profile lists it. */
  skills: { name: string; has: boolean }[];
}

export const INVITE_STATUSES = ['waiting', 'accepted', 'declined', 'withdrawn'] as const;
export type InviteStatus = (typeof INVITE_STATUSES)[number];
export const INVITE_LABEL: Record<InviteStatus, string> = {
  waiting: 'Waiting for an answer',
  accepted: 'Said yes',
  declined: 'Said no',
  withdrawn: 'Taken back',
};

export const REPORT_REASONS = ['not_real', 'rude', 'asks_money', 'knows_me', 'other'] as const;
export type ReportReason = (typeof REPORT_REASONS)[number];
export const REPORT_LABEL: Record<ReportReason, string> = {
  not_real: 'The job does not look real',
  asks_money: 'It asks for money or private details',
  rude: 'It is rude or unfair',
  knows_me: 'They seem to know who I am',
  other: 'Something else is wrong',
};

/** Invitations one company may send in 24 hours, whoever on the team sends them. */
export const INVITES_PER_DAY = 10;
export const NOTE_SHORTEST = 40;
export const NOTE_LIMIT = 600;
export const MESSAGE_LIMIT = 2000;
export const MESSAGES_PER_DAY = 60;
export const BLOCKS_LIMIT = 50;
/** People read in one search. The screen says so when there are more. */
export const PEOPLE_SHOWN = 100;

export const personPath = (roleId: number, key?: string) =>
  `/hiring/people?role=${roleId}${key ? `&person=${key}` : ''}`;
