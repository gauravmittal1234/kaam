import { z } from 'zod';
import type { Engagement, WorkMode } from '@/lib/engagement';
import { MATCH_STATES, type MatchState } from './schema';

/** Shapes for matches. Safe to import from client components. */

/** AI notes asked for one person's matches in 24 hours: three full sets of ten. */
export const MATCH_NOTES_PER_DAY = 30;

export const DIMENSIONS = [
  'title',
  'skills',
  'seniority',
  'location',
  'engagement',
  'industry',
  'funding_stage',
  'company_size',
  'pay',
] as const;
export type Dimension = (typeof DIMENSIONS)[number];

/**
 * fit: counts for the role. gap: counts against it, or something the posting asks for
 * that the profile lacks. outside: fails something the candidate said they need.
 * note: could not be compared, and why.
 */
export const REASON_KINDS = ['fit', 'gap', 'outside', 'note'] as const;
export type ReasonKind = (typeof REASON_KINDS)[number];

export const matchReasonsSchema = z
  .array(
    z.object({
      kind: z.enum(REASON_KINDS),
      dimension: z.enum(DIMENSIONS),
      text: z.string().min(1).max(300),
      /** The years are clearly not theirs: whatever else fits, it is no strong fit. */
      isFar: z.boolean().optional(),
    }),
  )
  .max(30);
export type MatchReason = z.infer<typeof matchReasonsSchema>[number];

/**
 * The most a role can score while something is missing. "100" above a line that says what
 * the person lacks reads as a mistake. Reasons about pay are never gaps, so this gives
 * nothing about the private minimum away.
 */
export const SCORE_WITH_GAP = 95;
/** The most when the years are clearly not theirs: one under what is called strong everywhere. */
export const SCORE_WHEN_FAR = 79;
export const scoreCeiling = (reasons: readonly Pick<MatchReason, 'kind' | 'isFar'>[]): number =>
  reasons.some((reason) => reason.isFar)
    ? SCORE_WHEN_FAR
    : reasons.some((reason) => reason.kind === 'gap')
      ? SCORE_WITH_GAP
      : 100;

export { MATCH_STATES, type MatchState };

export const MATCH_VIEWS = ['fits', 'outside', 'saved', 'dismissed'] as const;
export type MatchView = (typeof MATCH_VIEWS)[number];

export const MATCH_SORTS = ['best', 'newest'] as const;
export type MatchSort = (typeof MATCH_SORTS)[number];

export const POSTED_WITHIN_DAYS = [7, 14, 30] as const;

export const PAGE_SIZE = 20;
/** After this many days a posting is called old, and comes after fresher ones. */
export const OLD_POSTING_DAYS = 90;

export interface MatchFilters {
  view: MatchView;
  sort: MatchSort;
  /** Free text over role title and company name. */
  search: string;
  /** Indian cities in their fixed spelling (see roles/location.ts). Any of them will do. */
  cities: string[];
  /** Remote jobs. With cities chosen too: those, and the remote ones. */
  isRemote: boolean;
  /** Leaves out roles that do not say. */
  engagement: Engagement | null;
  fundingStage: string | null;
  companySize: string | null;
  industry: string | null;
  postedWithinDays: number | null;
  page: number;
}

export const DEFAULT_FILTERS: MatchFilters = {
  view: 'fits',
  sort: 'best',
  search: '',
  cities: [],
  isRemote: false,
  engagement: null,
  fundingStage: null,
  companySize: null,
  industry: null,
  postedWithinDays: null,
  page: 1,
};

export interface PostedPay {
  min: number | null;
  max: number | null;
  currency: string;
  interval: string;
}

export interface MatchListItem {
  roleId: number;
  title: string;
  companyId: number;
  companyName: string;
  /** False while Rolish has not reviewed the company, or has it on hold. */
  /** Reviewed, or named by the candidate themselves: it can be pitched to. */
  isCompanyReviewed: boolean;
  /** A job they added. Nobody else sees it. */
  isAddedByYou: boolean;
  /** The site they saved it from with the side panel: "Naukri". */
  savedFrom: string | null;
  /** Its checked domain, when it has one and is not reviewed. */
  unreviewedDomain: string | null;
  /** Indian cities across the role's postings, in fixed spellings. */
  cities: string[];
  /** 'india': remote within India. 'unclear': remote, countries not stated. */
  remote: 'india' | 'unclear' | null;
  /** Null: the posting does not say. */
  engagement: Engagement | null;
  contractMonths: number | null;
  /** Said only for a role posted on Rolish. */
  workMode: WorkMode | null;
  fundingStage: string | null;
  industry: string | null;
  postedAt: Date | null;
  score: number;
  isOutsidePreferences: boolean;
  state: MatchState;
  /** Exactly what the posting states. Null: it states none. */
  pay: PostedPay | null;
  /** What tells this role apart from the next one. */
  topReasons: MatchReason[];
  /** What it fails of what the candidate said they need. Empty when it fails nothing. */
  misses: Dimension[];
}

/** What the filters look at in one role: enough to count every choice in the browser's stead. */
export interface FilterFacts {
  cities: string[];
  isRemote: boolean;
  engagement: string | null;
  fundingStage: string | null;
  companySize: string | null;
  industry: string | null;
  postedAt: Date | null;
}

export interface MatchList {
  items: MatchListItem[];
  total: number;
  page: number;
  pageCount: number;
  /** Counts for the view switch, with the other filters ignored. */
  counts: Record<MatchView, number>;
  /** The same with them: what each view has with the search and the filters that are on. */
  found: Record<MatchView, number>;
}

export interface MatchDetail {
  /** With the AI note's nudge, as the list shows it. */
  score: number;
  /** How far the AI note moved the score, or 0. */
  aiAdjustment: number;
  isOutsidePreferences: boolean;
  state: MatchState;
  reasons: MatchReason[];
  /** Written by the AI for a few top matches. Untrusted text; labelled as AI on screen. */
  aiNote: string | null;
  computedAt: Date;
}

/** What a connected assistant may be given about one match. */
export interface MatchWithoutPay {
  score: number;
  reasons: MatchReason[];
}

/** Why the Matches screen has, or does not have, a list to show. */
export type MatchReadiness =
  | { status: 'no_profile' }
  | { status: 'no_preferences' }
  | { status: 'no_sync' }
  | { status: 'computing' }
  | {
      status: 'ready';
      computedAt: Date;
      consideredCount: number;
      lastSyncAt: Date | null;
      /** Something changed since: the list is about to be worked out again. */
      isUpdating: boolean;
    };
