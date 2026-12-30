import type { Asked, Answer } from './match';
import type { FormFile } from './messages';
import type { Need, RunnerSite } from './contract';
import type { Detail } from './messages';

/** Why a page cannot go on without the person. */
export interface Stop {
  reason: Need;
  detail?: Detail;
}
export const isStop = (it: unknown): it is Stop =>
  typeof it === 'object' && it !== null && 'reason' in it;

/** A question of the form, and how to write into it. */
export interface Control extends Omit<Asked, 'options'> {
  /** Read when they are needed: some lists have to be opened first. */
  options: () => Promise<string[]>;
  /** True when the page shows the values afterwards. */
  put: (values: string[]) => Promise<boolean>;
  /** Instead of an exact option: a place from a list the site looks up, or a dialling code. */
  choose?: (value: string) => Promise<boolean>;
  /** Nobody here can fill it in: a second file, or a kind of field that is not known. */
  byHand?: true;
}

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
  open: () => Promise<'form' | 'already' | Stop>;
  /** The form itself. Null: this page is not what the recipe knows. */
  form: () => HTMLElement | null;
  /** Null: this site does not take a file. */
  attach: ((file: File) => Promise<boolean>) | null;
  controls: (form: HTMLElement) => Control[];
  /** The last button. It is pressed by the runner's page script alone. */
  button: () => HTMLElement | null;
  /** The site's own words that it has the application. Never a guess from a missing form. */
  confirmed: () => string | null;
  /** The page says they have applied before, on a later visit too. Its own words. */
  already?: () => string | null;
  /** Only for a site that asks after the press. Called again and again until confirmed. */
  talk?: (talk: Talk) => Promise<Heard>;
}

export function toFile({ name, data }: FormFile): File {
  const text = atob(data);
  const bytes = Uint8Array.from(text, (char) => char.charCodeAt(0));
  return new File([bytes], name, { type: 'application/pdf' });
}
