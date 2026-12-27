import { z } from 'zod';
import type {
  CheckStatus,
  ClaimStatus,
  DocAuthor,
  DocKind,
  EmailSource,
  NameSource,
  PitchStage,
  PitchStatus,
  RecipientType,
  SizeTier,
  SourceKind,
} from './schema';

/** Shapes and limits for pitches. Safe to import from client components. */

/** How many times a candidate may ask the AI to draft a pitch in 24 hours. Bounds AI cost. */
export const PITCH_GENERATIONS_PER_DAY = 10;
/** How many re-checks of edited text a candidate may ask for in 24 hours. */
export const PITCH_RECHECKS_PER_DAY = 30;
/** After removing unsupported sentences the text is checked again, at most this many times. */
export const MAX_FIX_ROUNDS = 2;
/** An email with fewer checked sentences of substance than this is not worth sending. */
export const MIN_EMAIL_SENTENCES = 2;
export const MIN_CASE_STUDY_SENTENCES = 3;

export const DOC_LIMITS = {
  title: 150,
  email: 4000,
  case_study: 8000,
  resume: 12_000,
} as const;

export const DOC_LABELS: Record<DocKind, string> = {
  email: 'Email',
  case_study: 'Case study',
  resume: 'Tailored resume',
};

/** Something a claim can be checked against. `text` is untrusted unless we rendered it. */
export interface EvidenceSource {
  /** Stable within one check: "profile", "job_post", "company_facts", "page-123". */
  id: string;
  kind: SourceKind;
  /** Shown to the candidate next to the quote. */
  label: string;
  url: string | null;
  fetchedAt: Date | null;
  text: string;
}

export interface UnitRef {
  doc: DocKind;
  text: string;
  /** Shown to the claims check before the text: the job a resume highlight is listed under. */
  lead?: string;
  /** When set, the only part of the profile that may back this line. */
  within?: string;
}

export interface CheckedClaim {
  doc: DocKind;
  sentence: string;
  claim: string;
  sourceKind: SourceKind | null;
  sourceLabel: string | null;
  sourceUrl: string | null;
  sourceFetchedAt: Date | null;
  quote: string | null;
  status: ClaimStatus;
}

export interface CheckResult {
  claims: CheckedClaim[];
  /**
   * Sentences the extraction pass did not report on, or reported as holding no claim when
   * the screen says they state a fact. They count as not checked.
   */
  uncovered: UnitRef[];
}

export const uncheckedSchema = z.array(z.string()).catch([]);

// ---------------------------------------------------------------------------
// What the review screen shows
// ---------------------------------------------------------------------------

export type UnitState = 'plain' | 'supported' | 'flagged' | 'not_checked';

export interface UnitView {
  text: string;
  state: UnitState;
  /** Numbers of this sentence's claims in the pitch's claim list. */
  claimNumbers: number[];
}

export interface VersionView {
  versionNo: number;
  author: DocAuthor;
  createdAt: Date;
  restoredFromVersion: number | null;
}

export interface DocumentView {
  kind: DocKind;
  title: string | null;
  titleState: UnitState;
  titleClaimNumbers: number[];
  body: string;
  versionNo: number;
  author: DocAuthor;
  /** Paragraphs (or resume lines) of units, in order. */
  blocks: UnitView[][];
  notCheckedCount: number;
  versions: VersionView[];
}

export interface ClaimView {
  number: number;
  doc: DocKind;
  sentence: string;
  claim: string;
  status: ClaimStatus;
  sourceKind: SourceKind | null;
  sourceLabel: string | null;
  sourceUrl: string | null;
  sourceFetchedAt: Date | null;
  quote: string | null;
}

export interface RecipientView {
  id: number;
  type: RecipientType;
  fullName: string | null;
  email: string | null;
  nameSource: NameSource | null;
  emailSource: EmailSource | null;
  emailConfidence: 'high' | 'medium' | 'low' | null;
  isEmailVerified: boolean;
}

export interface PlanView {
  to: RecipientView | null;
  cc: RecipientView | null;
  followUps: { recipient: RecipientView; afterDays: number }[];
  /** Types the plan for this size uses that nobody has been found or named for yet. */
  missing: RecipientType[];
  /** Named, but without an address yet. */
  needAddress: RecipientView[];
  /** Types left out for a company of this size. */
  skipped: RecipientType[];
}

export interface PitchSummary {
  id: number;
  roleId: number;
  roleTitle: string;
  companyId: number;
  companyName: string;
  status: PitchStatus;
  stage: PitchStage;
  updatedAt: Date;
  approvedAt: Date | null;
  /** When the first email went out. A sent pitch can no longer be changed. */
  sentAt: Date | null;
}

/** For a company that is not reviewed or is on hold. The candidate is not told which, or why. */
export const PITCH_ON_HOLD =
  'Pitches to this company are on hold while Rolish checks the company’s details. You can’t send anything to it for now.';

export interface PitchView {
  id: number;
  status: PitchStatus;
  stage: PitchStage;
  failure: string | null;
  checkStatus: CheckStatus;
  createdAt: Date;
  /** When the first email went out. A sent pitch can no longer be changed. */
  sentAt: Date | null;
  role: { id: number; title: string; isOpen: boolean };
  company: {
    id: number;
    name: string;
    sizeBand: string | null;
    websiteDomain: string | null;
    /** Rolish has not reviewed the company, or has it on hold: nothing can be sent to it. */
    isOnHold: boolean;
  };
  sizeTier: SizeTier | null;
  sizeTierSource: 'company' | 'candidate' | null;
  documents: { email: DocumentView; caseStudy: DocumentView; resume: DocumentView } | null;
  claims: ClaimView[];
  counts: { supported: number; flagged: number; notChecked: number };
  recipients: RecipientView[];
  plan: PlanView | null;
  voice: { isAvailable: boolean; isIncluded: boolean; durationSeconds: number | null };
  research: {
    status: string;
    fetchedAt: Date;
    pages: { url: string; title: string | null }[];
  } | null;
  approval: {
    approvedAt: Date | null;
    voidedAt: Date | null;
    /** Why the pitch cannot be approved yet, in plain words. Empty: it can. */
    blockers: string[];
  };
}
