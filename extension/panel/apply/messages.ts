import type { Need, NextTask, RunnerSite } from './contract';
import type { Answer, Question } from './match';

/** What the page and the worker say to each other. The page asks, the worker decides. */

/** Finer than the contract's reasons. It is shown in the panel and never sent. */
export type Detail = 'slow' | 'by_hand' | 'no_resume' | 'cut' | 'not_told' | 'closed';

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
}
export type Told =
  | Fill
  /** The one time the page may press. */
  | { do: 'press'; until: number }
  /** It was pressed: only look for the site's own confirmation. */
  | {
      do: 'watch';
      site: RunnerSite;
      until: number;
      fields: Fill['fields'];
      answers: Answer[];
      /** Pressed in an earlier run. The page may say by now that they have applied. */
      isResumed: boolean;
    }
  /** The person has taken over: only look whether they sent it themselves. */
  | { do: 'theirs'; site: RunnerSite }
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
      /** The last button was not pressed, or the site itself is still asking. */
      isUnsent: boolean;
    }
  /** The site waits for the person before it answers: a CAPTCHA or a code after the press. */
  | { kind: 'apply:waits'; reason: 'captcha' | 'code' }
  | { kind: 'apply:confirmed'; proof: string }
  /** Told to press, and did not: they pressed Stop in that moment. */
  | { kind: 'apply:held' }
  | { kind: 'apply:silent' }
  | { kind: 'apply:stop' };

export type FromPanel = { kind: 'apply:stop' } | { kind: 'apply:go' } | { kind: 'apply:look' };
/** To a page that was left to the person: ask again what to do. */
export interface Again {
  kind: 'apply:again';
}
/** To the page, at any moment. */
export interface Halt {
  kind: 'apply:halt';
}
