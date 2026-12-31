import { z } from 'zod';
import type { BrokenRule } from '@/modules/email-rules/rules';
import type { StudyTopics } from '@/modules/study/draft';
import type { UnitTag } from '@/modules/study/grammar';
import type { AddressProvenance } from '@/ports/email-finder';
import type {
  CheckedBy,
  CheckStatus,
  ClaimStatus,
  DocAuthor,
  DocKind,
  EmailSource,
  NameSource,
  PitchStage,
  PitchStatus,
  RecipientType,
  SelfSentStage,
  SelfSentWay,
  SizeTier,
  SourceKind,
  Writer,
} from './schema';

/** Shapes and limits for pitches. Safe to import from client components. */

/** How many times a candidate may ask the AI to draft a pitch in 24 hours. Bounds AI cost. */
export const PITCH_GENERATIONS_PER_DAY = 10;
/** People a candidate may name in 24 hours for whom the paid email finder is asked. */
export const PITCH_NAME_LOOKUPS_PER_DAY = 5;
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
  case_study: 14_000,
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
  /** What a sentence of the case study is, told to the check beside it. */
  tag?: UnitTag;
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
  /** Left out: judged by the second AI pass. */
  checkedBy?: CheckedBy;
}

export interface CheckResult {
  claims: CheckedClaim[];
  /**
   * Sentences the extraction pass did not report on, or reported as holding no claim when
   * the screen says they state a fact. They count as not checked.
   */
  uncovered: UnitRef[];
}

/** A page the candidate's own AI says it read, with the sentence it was used for. Outside text. */
export const ownPagesSchema = z
  .array(
    z.object({
      url: z.string(),
      title: z.string(),
      quote: z.string(),
      sentences: z.array(z.string()),
    }),
  )
  .catch([]);
export type OwnPage = z.infer<typeof ownPagesSchema>[number];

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
  checkedBy: CheckedBy;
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
  /** Why this person, when the email finder named them. */
  foundReason: string | null;
  /** Whether the finder saw the address on the web or worked it out. Null: it does not say. */
  emailProvenance: AddressProvenance | null;
  /** A public page that shows the address. */
  foundSourceUrl: string | null;
  /** The candidate put them first, whatever the company's size says. */
  isPutFirst: boolean;
}

/** Something the candidate can do themselves when nobody was found to write to. */
export type ContactOption =
  /** The inbox the company itself prints. */
  | { kind: 'careers_inbox'; email: string }
  /** The company's own page for applying to this role. */
  | { kind: 'apply_link'; url: string }
  /** Name a person and type their address: `addRecipient`. */
  | { kind: 'type_address' }
  /** The email as text, to send on LinkedIn or anywhere else. */
  | { kind: 'copy_text'; subject: string; body: string };

export interface ContactHelp {
  /** Why nobody is there. For the words, see `contactHelpText`. */
  reason: 'nobody_found' | 'limit_reached' | 'finder_off';
  options: ContactOption[];
}

/** Another person at the company the candidate may choose instead. */
export interface OtherPerson {
  personId: number;
  fullName: string;
  position: string;
  reason: string;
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

/** The candidate says they sent it themself. Rolish did not, and cannot see what came of it. */
export interface SelfSent {
  /** The day, written YYYY-MM-DD. */
  on: string;
  via: SelfSentWay;
  stage: SelfSentStage;
}
export type { SelfSentStage, SelfSentWay };

export const SELF_SENT_LABEL: Record<SelfSentWay, string> = {
  company_page: 'On the company’s page',
  linkedin: 'On LinkedIn',
  whatsapp: 'On WhatsApp',
  own_email: 'From my own email',
  other: 'Another way',
  job_site: 'On another site',
};
/** The same, inside a sentence that starts with "You sent this yourself". */
export const SELF_SENT_TEXT: Record<SelfSentWay, string> = {
  company_page: 'on the company’s page',
  linkedin: 'on LinkedIn',
  whatsapp: 'on WhatsApp',
  own_email: 'from your own email',
  other: 'another way',
  job_site: 'on another site',
};

/** The same as one name, for a row: "LinkedIn · 31 Dec". */
export const SELF_SENT_NAME: Record<SelfSentWay, string> = {
  company_page: 'Company page',
  linkedin: 'LinkedIn',
  whatsapp: 'WhatsApp',
  own_email: 'Your email',
  other: 'Sent by you',
  job_site: 'Another site',
};

/** An application they made on another site: the day, and the site as they saved it. */
export interface Applied {
  /** The day, written YYYY-MM-DD. */
  on: string;
  /** "Naukri". Null: they did not say where. */
  site: string | null;
}

export interface PitchSummary {
  /** To a company with no posted job: `roleTitle` is the work they would do. */
  isDirect: boolean;
  id: number;
  roleId: number;
  roleTitle: string;
  companyId: number;
  companyName: string;
  status: PitchStatus;
  stage: PitchStage;
  writer: Writer;
  updatedAt: Date;
  approvedAt: Date | null;
  /** When the first email went out. A sent pitch can no longer be changed. */
  sentAt: Date | null;
  selfSent: SelfSent | null;
  /** They applied on another site, whether or not a pitch is written too. */
  applied: Applied | null;
}

/** For a company that is not reviewed or is on hold. The candidate is not told which, or why. */
export const PITCH_ON_HOLD =
  'Pitches to this company are on hold while Rolish checks the company’s details. You can’t send anything to it for now.';

/** The steps of a pitch, as every screen names them. */
export const PITCH_STEPS = ['Who gets it', 'Read', 'Send'] as const;

/** What still stands between the words and a checked pitch, in one sentence. Null: nothing. */
export function uncheckedText(notChecked: number, flagged: number): string | null {
  const parts = [
    notChecked > 0
      ? `${notChecked} ${notChecked === 1 ? 'sentence' : 'sentences'} not checked`
      : '',
    flagged > 0 ? `${flagged} ${flagged === 1 ? 'claim' : 'claims'} not backed` : '',
  ].filter(Boolean);
  return parts.length > 0 ? `This pitch has ${parts.join(' and ')}.` : null;
}

/** What was on the screen is not what is stored: nothing is approved and nothing goes. */
export const PITCH_CHANGED =
  'This pitch changed after you opened it, so nothing was sent. Read it again, then send it.';

export interface PitchView {
  id: number;
  status: PitchStatus;
  stage: PitchStage;
  failure: string | null;
  checkStatus: CheckStatus;
  /** Who writes it. */
  writer: Writer;
  /** Pages their own AI says it read. Rolish read none of them. */
  ownPages: OwnPage[];
  createdAt: Date;
  /** When the present draft was asked for: a pitch written again starts its wait again. */
  draftingSince: Date;
  /** The topics weighed for the case study. Null: written before they were kept. */
  topics: StudyTopics | null;
  /** When the first email went out. A sent pitch can no longer be changed. */
  sentAt: Date | null;
  selfSent: SelfSent | null;
  role: {
    id: number;
    title: string;
    isOpen: boolean;
    /** A job the candidate added, or none at all: nobody else sees it. */
    isPrivate: boolean;
    /** No job is posted: `title` is the work they would do. */
    isDirect: boolean;
  };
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
  /** What there is when one of the three is missing: to read, never to approve. */
  partDocuments?: DocumentView[];
  /** How the attached resume says the candidate can be reached. */
  resumeContact: string[];
  claims: ClaimView[];
  counts: { supported: number; flagged: number; notChecked: number };
  /** The candidate's own standing rules that the email breaks as it reads now. */
  brokenRules: BrokenRule[];
  recipients: RecipientView[];
  plan: PlanView;
  /** Set when no person with an address is on the pitch. */
  contactHelp: ContactHelp | null;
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
    /** Names exactly what an approval would cover now. Null while something is missing. */
    fingerprint: string | null;
  };
}
