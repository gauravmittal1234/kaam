import type { Engagement } from '@/lib/engagement';
import type { FeedPay } from '@/ports/job-feed';
import type { PlacedLocation } from './location';
import type { IndiaFit, RoleProvider, SyncStatus } from './schema';

export interface RoleDetail {
  id: number;
  companyId: number;
  companyName: string;
  provider: RoleProvider;
  /** Only this candidate sees it: they added it. */
  isPrivate: boolean;
  /** The caller writes to the company without a posting: there is no job behind it. */
  isDirect: boolean;
  title: string;
  department: string | null;
  employmentType: string | null;
  /** Null: the posting does not say. */
  engagement: Engagement | null;
  contractMonths: number | null;
  /** Null: the posting does not say. */
  isRemote: boolean | null;
  indiaFit: IndiaFit;
  /** Plain text from outside. Show escaped. */
  descriptionText: string;
  /** Empty only for a private role the candidate gave no link for. */
  applyUrl: string;
  postedAt: Date | null;
  /** Exactly what the posting states; null when it states nothing. */
  pay: FeedPay | null;
  firstSeenAt: Date;
  /** The last time the posting was on the company's board when we read it. */
  lastSeenAt: Date;
  closedAt: Date | null;
  isOpen: boolean;
  /** Set when this posting is grouped under another with the same title and text. */
  duplicateOfRoleId: number | null;
  locations: PlacedLocation[];
  /** Open postings with the same title and text, grouped under this one. */
  otherPostings: { id: number; locations: string[]; applyUrl: string }[];
}

/** A role as matching needs it: one per group of identical postings, places merged. */
export interface MatchableRole {
  id: number;
  companyId: number;
  title: string;
  department: string | null;
  employmentType: string | null;
  /** Null: the posting does not say. */
  engagement: Engagement | null;
  contractMonths: number | null;
  descriptionText: string;
  contentHash: string;
  postedAt: Date | null;
  pay: FeedPay | null;
  /** Indian cities named by any posting in the group. */
  indiaCities: string[];
  /** Some posting in the group names a place in India (an office, or remote in India). */
  isInIndia: boolean;
  /** Some posting in the group is remote and open to India. */
  isRemoteIndia: boolean;
  /** Some posting in the group is remote without naming a country. */
  isRemoteUnclear: boolean;
  /** The places as written. Only for a job the candidate added, which may be anywhere. */
  namedPlaces?: string[];
  /** Its places outside India as written, of every posting in the group. Only where asked for. */
  placesAbroad?: string[];
}

export interface SyncResult {
  status: Exclude<SyncStatus, 'running'>;
  runId: number;
  fetched: number;
  skipped: number;
  created: number;
  updated: number;
  closed: number;
  reopened: number;
  /** Something a candidate could notice changed, so matches need working out again. */
  changed: boolean;
  /** There were too many new postings for one go: read the board again soon. */
  hasMore: boolean;
  error: string | null;
}

export interface SyncRun {
  id: number;
  companyId: number;
  status: SyncStatus;
  startedAt: Date;
  finishedAt: Date | null;
  fetchedCount: number;
  skippedCount: number;
  newCount: number;
  updatedCount: number;
  closedCount: number;
  reopenedCount: number;
  error: string | null;
}

export interface SyncSummary {
  /** Null: no board has ever been read successfully. */
  lastSucceededAt: Date | null;
  openRoles: number;
  /** Open roles in India or remote and open to India. */
  indiaRoles: number;
  companiesWithRoles: number;
}
