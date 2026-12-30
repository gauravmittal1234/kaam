import {
  LIMITS,
  type AnswersResponse,
  type JobDraft,
  type JobView,
  type MessageResponse,
  type PersonDraft,
  type PersonResponse,
  type Relation,
  type TodayResponse,
} from './contract';
import type { ApplyList } from './apply/api';
import type { RunnerSite } from './apply/contract';
import type { Place } from './apply/sites';
import type { Past, Pause, Restore, Restored, Run } from './apply/state';
import type { Visit } from './visit';

export type Tab = 'page' | 'today' | 'answers' | 'apply';
/** Where the connection to Rolish is kept, on this computer. */
export const ACCOUNT_KEY = 'account';
export interface Account {
  token: string;
  label: string;
}
/** Whom the words are for. A new subject writes new words; typing over them keeps them. */
export interface Writing {
  name: string;
  relation: Relation | 'network';
  roleId: number | null;
  kind: 'note' | 'message';
  words: MessageResponse | null;
}
export interface Problem {
  text: string;
  again: (() => void) | null;
}

/** What the runner is doing, as it wrote it down, and what Rolish has in line. */
export interface Applying {
  run: Run | null;
  /** A resume that goes on their profile now, and how the last one went. */
  restore: Restore | null;
  restored: Restored | null;
  past: Past[];
  pause: Pause;
  /** The sites that Chrome lets this browser open. */
  allowed: RunnerSite[];
  /** What waits, and which sites are on. Null: Rolish has not said it. */
  list: ApplyList | null;
  /** When it said so. What ended here after that is newer. */
  listAt: number;
  /** Asked whether these went through, they said not yet. */
  notYet: number[];
}

/** Everything the panel shows. It lives in memory only; the account alone is kept. */
export interface State {
  account: Account | null;
  tab: Tab;
  visit: Visit | null;
  /** The person is on another tab or page than the one that was read. */
  hasMoved: boolean;
  /** They let the panel read job sites on a press inside it. */
  hasSites: boolean;
  /** The job as read from the page and corrected here. */
  draft: JobDraft | null;
  view: JobView | null;
  isEditing: boolean;
  /** Who raised the post or hires for the job, to be saved with it. */
  poster: PersonDraft | null;
  isPosterKept: boolean;
  /** What is open under the job: the day they applied, or a person to add. */
  open: 'applied' | 'person' | null;
  appliedOn: string;
  newPerson: PersonDraft;
  /** The profile that was read, and what Rolish knows of them. */
  found: PersonResponse | null;
  target: string;
  writing: Writing | null;
  today: TodayResponse | null;
  answers: AnswersResponse | null;
  answersFor: number | null;
  pay: { label: string; value: string }[] | null;
  apply: Applying;
  /** The name of the action that is running. */
  busy: string | null;
  problem: Problem | null;
  copied: string | null;
  code: string;
}

export const emptyPerson = (more: Partial<PersonDraft> = {}): PersonDraft => ({
  relation: 'hiring_manager',
  name: '',
  title: '',
  company: '',
  profileUrl: '',
  email: '',
  isEmailFromPost: false,
  note: '',
  remindOn: '',
  ...more,
});

export const RELATION_NAMES: readonly (readonly [Relation, string])[] = [
  ['hiring_manager', 'Hiring manager'],
  ['recruiter', 'Recruiter'],
  ['founder', 'Founder'],
  ['word_in', 'Can put in a word'],
];
export const relationName = (relation: Relation): string =>
  RELATION_NAMES.find(([key]) => key === relation)?.[1] ?? '';

/** A first guess from the title they give themselves. The person can change it. */
export function relationOf(title: string): Relation {
  if (
    /\b(recruit\w*|talent|hr|human resources|people (ops|operations|partner)|sourcer|staffing)\b/i.test(
      title,
    )
  ) {
    return 'recruiter';
  }
  return /\b(co-?founder|founder|ceo|chief executive|owner)\b/i.test(title)
    ? 'founder'
    : 'hiring_manager';
}

/** What a job cannot be saved without. */
export const missingIn = (draft: JobDraft): ('title' | 'company' | 'description')[] => [
  ...(draft.title.trim().length < 2 ? (['title'] as const) : []),
  ...(draft.company.trim().length < 2 ? (['company'] as const) : []),
  ...(draft.description.trim().length < LIMITS.minJobText ? (['description'] as const) : []),
];

export const newState = (): State => ({
  account: null,
  tab: 'page',
  visit: null,
  hasMoved: false,
  hasSites: false,
  draft: null,
  view: null,
  isEditing: false,
  poster: null,
  isPosterKept: true,
  open: null,
  appliedOn: '',
  newPerson: emptyPerson(),
  found: null,
  target: '',
  writing: null,
  today: null,
  answers: null,
  answersFor: null,
  pay: null,
  apply: {
    run: null,
    restore: null,
    restored: null,
    past: [],
    pause: null,
    allowed: [],
    list: null,
    listAt: 0,
    notYet: [],
  },
  busy: null,
  problem: null,
  copied: null,
  code: '',
});

/** What a screen may do. The panel itself keeps how. */
export interface Panel {
  state: State;
  set: (change: Partial<State>) => void;
  /** Change something, then bring the part with this id into sight. */
  show: (change: Partial<State>, id: string) => void;
  go: (path: string) => void;
  openLink: (address: string) => void;
  copy: (key: string, text: string) => void;
  pair: (code: string) => void;
  readAgain: () => void;
  /** Let "Read this one" work on the job sites, without the icon. */
  allowSites: () => void;
  byHand: () => void;
  look: () => void;
  openJob: (roleId: number) => void;
  saveJob: () => void;
  setJobState: (state: 'saved' | 'dismissed' | 'new') => void;
  setApplied: (on: string | null) => void;
  addPersonToJob: () => void;
  removePerson: (personId: number) => void;
  /** The job to put the person on. Empty: none. */
  pickJob: (roleId: string) => void;
  /** Their company was corrected: the jobs there are looked up again. */
  nameCompany: (company: string) => void;
  addToJob: () => void;
  addToNetwork: () => void;
  write: (writing: Omit<Writing, 'words' | 'kind'>) => void;
  loadToday: () => void;
  personDone: (personId: number) => void;
  loadAnswers: (roleId: number | null) => void;
  showPay: () => void;
  downloadResume: () => void;
  /** Chrome asks its own question, for these sites alone. */
  allowPlace: (place: Pick<Place, 'name' | 'sites'>) => void;
  askRolish: () => void;
  /** "Did it go through?" */
  wentThrough: (job: { id: number; site: RunnerSite; title: string; company: string }) => void;
  notYet: (id: number) => void;
  stopApplying: () => void;
  goOnApplying: () => void;
  showTab: (tabId: number) => void;
}
