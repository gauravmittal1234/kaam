import type { Asked, Answer } from './match';
import type { FormFile } from './messages';
import type { Need, RunnerSite } from './contract';
import type { Detail } from './messages';

/** Why a page cannot go on without the person. */
export interface Stop {
  reason: Need;
  detail?: Detail;
}

/** A question of the form, and how to write into it. */
export interface Control extends Omit<Asked, 'options'> {
  /** Read when they are needed: some lists have to be opened first. */
  options: () => Promise<string[]>;
  /** What stands there already, from their own account on this site. Empty: nothing. */
  current?: () => string;
  /** True when the page shows the values afterwards. */
  put: (values: string[]) => Promise<boolean>;
  /** Instead of an exact option: a place from a list the site looks up, or a dialling code. */
  choose?: (value: string) => Promise<boolean>;
  /** Nobody here can fill it in: a second file, or a kind of field that is not known. */
  byHand?: true;
}

/** The job is applied for on the company's page, behind this link or button. */
export interface Leave {
  leave: HTMLElement;
}
/**
 * Press a button on the way, never the last one, and look for what comes. Once. A site that takes
 * it only from a hand gets a hand: the person is asked to press it. Without a button it is theirs
 * from the start.
 */
export type Press = <T>(button: HTMLElement | null, look: () => T | null) => Promise<T | null>;

/** After the press, for a site that asks its questions only then. */
export interface Talk {
  answers: readonly Answer[];
  fields: Record<string, string>;
}
export type Heard =
  | { said: 'nothing' }
  /** The site shows that it does not have the application yet, and waits for this. */
  | ({ said: 'needs'; questions?: { question: string; options?: string[] }[] } & Stop);

/**
 * One site. Everything a recipe knows is where things are on that site's page. What to answer,
 * when to press and what to tell Rolish is the same for all of them, and is not here.
 */
export interface Recipe {
  site: RunnerSite;
  /** From the job to its form. 'already': the site says they applied before. */
  open: (press: Press) => Promise<'form' | 'already' | Stop | Leave>;
  /** The form itself. Null: this page is not what the recipe knows. */
  form: () => HTMLElement | null;
  /** Null: this site does not take a file. */
  attach: ((file: File) => Promise<boolean>) | null;
  controls: (form: HTMLElement) => Control[];
  /** Only for a form in steps. Which one is in front, in words that change with it. */
  step?: () => string;
  /** To the next step. Null: there is none to press. */
  next?: () => HTMLElement | null;
  /** This step takes the resume. */
  takesFileHere?: () => boolean;
  /** Questions of this step that the page did not accept. */
  wrong?: () => Control[];
  /** Before the last press: take back what the site ticked for itself. */
  tidy?: () => void;
  /** The parts of the form that `controls` has read. Anything required outside is asked about. */
  known?: (form: HTMLElement) => HTMLElement[];
  /** The last button. It is pressed by the runner's page script alone. */
  button: () => HTMLElement | null;
  /** Where the page would name the resume that it sends, when it is the one of their profile. */
  resumePlaces?: () => HTMLElement[];
  /** The site's own words that it has the application. Never a guess from a missing form. */
  confirmed: () => string | null;
  /** The page says they have applied before, on a later visit too. Its own words. */
  already?: () => string | null;
  /** It is asking right now. */
  isAsking?: () => boolean;
  /** Only for a site that asks after the press. Called again and again until confirmed. */
  talk?: (talk: Talk) => Promise<Heard>;
}

/** A portal keeps a list of files. With the company in its name, each can be told from the others. */
export function fileNameFor(name: string, company: string): string {
  const slug = company.replace(/[^\p{L}\p{N}]+/gu, '-').replace(/^-|-$/g, '');
  const stem = name.replace(/\.pdf$/i, '');
  return stem.toLowerCase().includes(slug.toLowerCase()) ? name : `${stem}-${slug}.pdf`;
}
export function toFile({ name, data }: FormFile): File {
  const text = atob(data);
  const bytes = Uint8Array.from(text, (char) => char.charCodeAt(0));
  return new File([bytes], name, { type: 'application/pdf' });
}
