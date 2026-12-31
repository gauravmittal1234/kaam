import type { Need, NextTask, RunnerSite } from './contract';
import type { Answer, Question } from './match';

/** What the page and the worker say to each other. The page asks, the worker decides. */

/** Finer than the contract's reasons. It is shown in the panel and never sent. */
export type Detail =
  'slow' | 'over' | 'by_hand' | 'no_resume' | 'cut' | 'not_told' | 'refused' | 'closed' | 'unheard';

export interface FormFile {
  name: string;
  /** Base64: messages are JSON. */
  data: string;
}
export interface Fill {
  do: 'fill';
  site: RunnerSite;
  company: string;
  fields: NextTask['fields'];
  answers: Answer[];
  resume: FormFile | null;
  /** An earlier page of this form took the resume. */
  isAttached: boolean;
  /** This job's resume has to be on their profile first. Only once the job proves to be one to apply for. */
  needsProfile: boolean;
  /** The file that is on their profile for this job. A page that shows another one sends nothing. */
  profileName: string | null;
}
/** What their profile shows of the resume on it, in its own words. */
export interface Shown {
  fileName: string | null;
  date: string | null;
}
/** On their Naukri profile, for the resume alone. */
export interface ToProfile {
  do: 'profile';
  /** `put`: ask for the file, once. `check`: it was given, and the page has loaded again. */
  step: 'put' | 'check';
  name: string;
  before: Shown | null;
  /** The page said that it took the file. */
  isTaken: boolean;
  /** What it is for, so that the sign can say it. */
  why: 'job' | 'try' | 'usual';
}
/** They apply themselves on a site whose form we do not know. See `help.ts`. */
export interface HelpTold {
  do: 'help';
  site: RunnerSite;
  title: string;
  company: string;
  fields: Fill['fields'];
  answers: Answer[];
  resume: FormFile | null;
  /** The page of the job itself, just opened. Rolish has yet to hear that it is theirs. */
  isFirst: boolean;
  /** Their press that led to this page, a moment ago. */
  led: { isSend: boolean } | null;
  /** Fields filled in on the pages before. */
  filled: number;
}
export type Told =
  | Fill
  | ToProfile
  /** The one time the page gets the file for the profile. */
  | { do: 'file'; file: FormFile }
  /** The one time the page may press. */
  | { do: 'press'; until: number }
  /** Everything is ready, and the person makes the last press. We look for the confirmation. */
  | { do: 'yours' }
  /** To the company's own page: the worker follows. */
  | { do: 'leave' }
  /** It was pressed: only look for the site's own confirmation. */
  | {
      do: 'watch';
      site: RunnerSite;
      until: number;
      fields: Fill['fields'];
      answers: Answer[];
      /** Pressed in an earlier run. The page may say by now that they have applied. */
      isResumed: boolean;
      profileName: string | null;
    }
  | HelpTold
  /** The person has taken over: only look whether they sent it themselves. */
  | { do: 'theirs'; site: RunnerSite }
  /** To "it went through": whether Rolish has it. */
  | { do: 'kept'; isHeard: boolean }
  | { do: 'nothing' };

export type FromPage =
  | { kind: 'apply:hello' }
  | { kind: 'apply:beat' }
  /** Everything is filled in and checked. Nothing has been pressed. */
  | { kind: 'apply:ready' }
  | {
      kind: 'apply:needs';
      reason: Need;
      detail?: Detail;
      questions?: Question[];
      /** How the form is built, without anything that was typed. For the panel, never sent. */
      form?: string;
      /** The last button was not pressed, or the site itself is still asking. */
      isUnsent: boolean;
    }
  /** This is a job to apply for on Naukri itself. Its resume goes on the profile first. */
  | { kind: 'apply:profile' }
  /** On the profile: the field is found, and this is what stands there now. */
  | { kind: 'apply:put'; before: Shown }
  /** The page has the file. It is loaded again, to see that it kept it. */
  | { kind: 'apply:given'; isTaken: boolean }
  /** The page shows it, after loading again. */
  | { kind: 'apply:shown'; fileName: string; shownDate: string }
  /** Another step of a long form, or one that waits for their hand. */
  | { kind: 'apply:step'; isAttached?: boolean; isWaiting?: boolean }
  /** The job is applied for on the company's page. With an address, or behind a button. */
  | { kind: 'apply:away'; href: string | null }
  /** The site waits for the person before it answers: a CAPTCHA or a code after the press. */
  | { kind: 'apply:waits'; reason: 'captcha' | 'code' }
  | { kind: 'apply:confirmed'; proof: string }
  /** Told to press, and did not: they pressed Stop in that moment. */
  | { kind: 'apply:held' }
  | { kind: 'apply:silent' }
  /** Helping: they pressed something like "Apply", "Next" or "Send". */
  | { kind: 'apply:hand'; isSend: boolean; filled: number }
  /** Helping: they say that it went through. */
  | { kind: 'apply:went' }
  | { kind: 'apply:stop' };

export type FromPanel =
  | { kind: 'apply:stop' }
  | { kind: 'apply:go' }
  | { kind: 'apply:look' }
  /** They say in the panel that this one went through. */
  | { kind: 'apply:sent'; job: { id: number; site: RunnerSite; title: string; company: string } };
/** To a page that was left to the person: ask again what to do. */
export interface Again {
  kind: 'apply:again';
}
/** To the page, at any moment. */
export interface Halt {
  kind: 'apply:halt';
}
