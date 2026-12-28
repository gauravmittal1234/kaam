import type { Caution } from './caution-text';

/** Shapes and limits for adding a job and writing to a company. Safe in client components. */

/** Links and texts one person may have read in 24 hours. Bounds web reads and AI cost. */
export const JOB_READS_PER_DAY = 20;
/** Open jobs one person may keep that they added themselves. */
export const MAX_ADDED_JOBS = 200;
/** What is kept of a long posting. */
export const POSTING_CHARS = 30_000;
/** What may be pasted at all. */
export const PASTE_CHARS = 100_000;
/** A posting shorter than this says too little to match or to write from. */
export const MIN_POSTING_CHARS = 40;

export const WORK_MODES = {
  unstated: 'Not said',
  office: 'Office or part office',
  remote: 'Remote',
};
export type WorkMode = keyof typeof WORK_MODES;
export const JOB_TYPES = {
  unstated: 'Not said',
  full_time: 'Full time',
  part_time: 'Part time',
  contract: 'Contract',
  internship: 'Internship',
} as const;
export type JobType = keyof typeof JOB_TYPES;

/** What Rolish read, for the candidate to correct. Empty text: the posting does not say. */
export interface JobDraft {
  title: string;
  company: string;
  /** "tidewater.example". Empty when the posting names no site of the company's own. */
  website: string;
  /** "Pune; Mumbai", as written. */
  places: string;
  workMode: WorkMode;
  jobType: JobType;
  /** As written: "18 to 25 LPA". */
  pay: string;
  description: string;
  /** Where the posting is. Empty for pasted text without a link. */
  link: string;
}

export interface ReadDraft {
  kind: 'draft';
  draft: JobDraft;
  cautions: Caution[];
  /** The line in which the posting says it is over. */
  closedLine: string | null;
  /** Plain sentences about what could not be done: text cut short, nothing read. */
  notes: string[];
}

export type JobRead =
  | ReadDraft
  /** The same job is in the candidate's matches already. */
  | { kind: 'known'; roleId: number }
  /** More than one job. One is read by its link, or its title is put on the text they share. */
  | {
      kind: 'several';
      jobs: { title: string; place: string; link: string | null }[];
      read: ReadDraft | null;
    }
  /** The page cannot be read. The candidate pastes the text; the link is kept. */
  | { kind: 'need_text'; message: string; link: string };

export interface CompanyChoice {
  id: number;
  name: string;
  websiteDomain: string | null;
}
