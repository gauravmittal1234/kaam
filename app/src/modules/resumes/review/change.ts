import { jobKeys } from '../build';
import type { ResumeSource } from '../types';
import type { ReviewInput } from './engine';
import { linesEdit } from './engine';
import { isBlank, type CheckId, type Edit, type Finding, type Option, type Part } from './types';

/** From what a person picked and typed to the change it makes. Pure. */

export type Values = Record<string, string>;

/** Shown in a sentence where nothing has been typed yet. */
export const GAP = '__';

/** The sentence with what was typed in its blanks. */
export function sentenceOf(parts: Part[], values: Values): string {
  return parts
    .map((part) => {
      if (typeof part === 'string') return part;
      if (isBlank(part)) return values[part.id]?.trim() || GAP;
      return values[part.of]?.trim() === '1' ? part.one : part.many;
    })
    .join('');
}

const NUMBER = /^\d[\d,]*(?:\.\d+)?$/;
/** The first blank that still needs something, and what to say about it. */
export function blankProblem(option: Option, values: Values): { id: string; text: string } | null {
  for (const part of option.parts ?? []) {
    if (!isBlank(part)) continue;
    const typed = values[part.id]?.trim() ?? '';
    if (!typed) {
      return {
        id: part.id,
        text: part.kind === 'number' ? 'Type your number.' : 'Fill in the blank.',
      };
    }
    if (part.kind === 'number' && !NUMBER.test(typed)) {
      return { id: part.id, text: 'Type a number, such as 12 or 4.5.' };
    }
  }
  return null;
}

/** Put these words where the finding is. `then` is a second line under the first. */
export function wordsEdit(
  { source, settings }: ReviewInput,
  finding: Finding,
  text: string,
  then?: string,
): Edit[] {
  const { place } = finding;
  switch (place.kind) {
    case 'line': {
      const from = source.experience[place.job]?.highlights ?? [];
      const edit = linesEdit(place.key.split(':')[0] as string, from, { [place.line]: text });
      if (then && edit.kind === 'lines') {
        const at = edit.to.findIndex((line) => line.was === place.line);
        edit.to.splice(at + 1, 0, { was: null, text: then });
      }
      return [edit];
    }
    case 'job': {
      const from = source.experience[place.job]?.highlights ?? [];
      const edit = linesEdit(place.key, from, {});
      if (edit.kind === 'lines') edit.to.push({ was: null, text });
      return [edit];
    }
    case 'extra': {
      const extras = (settings as { extras?: Record<string, unknown> }).extras ?? {};
      const from =
        place.list === 'project'
          ? ((extras.projects as { points: string[] }[] | undefined)?.[place.at]?.points ?? [])
          : ((extras[place.list] as string[] | undefined) ?? []);
      const to = from.flatMap((line, index) =>
        index === place.line ? [text, ...(then ? [then] : [])] : [line],
      );
      return [{ kind: 'extra', list: place.list, at: place.at, from, to }];
    }
    case 'headline':
      return [{ kind: 'headline', from: source.headline ?? '', to: text }];
    case 'summary':
      return [{ kind: 'summary', from: source.summary ?? '', to: text }];
    default:
      return [];
  }
}

/** Move one line to the top of its job. */
export function firstEdit(source: ResumeSource, job: number, line: number): Edit {
  const from = source.experience[job]?.highlights ?? [];
  const all = from.map((text, was) => ({ was, text }));
  const [moved] = all.splice(line, 1);
  return {
    kind: 'lines',
    job: jobKeys(source.experience)[job]?.key ?? '',
    from,
    to: moved ? [moved, ...all] : all,
  };
}

/** Rules whose question is answered once the person has chosen their words. */
const ANSWERED = new Set<CheckId>([
  'no-number',
  'no-base',
  'no-target',
  'weak-opening',
  'passive',
  'first-person',
  'tense',
  'same-opening',
  'line-long',
  'line-short',
  'empty-claim',
  'capitals',
  'slip',
  'summary-long',
  'summary-generic',
  'headline-vague',
  'skills-few',
  'skills-unlisted',
  'job-thin',
  'email-name',
]);
export const isAnswered = (check: CheckId) => ANSWERED.has(check);
