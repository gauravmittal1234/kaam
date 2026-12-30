import { writeDay, writeMoment } from '@/lib/india-time';
import type { NotesView } from './notes';
import type { PointKind } from './queries';
import { formatClock, type TranscriptEntry } from './transcript';

/**
 * A copy of the notes to keep or to give to somebody, with only the parts the person picks.
 * It is made on request, for the person themselves. Rolish sends it to nobody.
 */

export const COPY_PARTS = ['summary', 'own', 'words'] as const;
export type CopyPart = (typeof COPY_PARTS)[number];

export interface CopySection {
  title: string;
  lines: { lead: string | null; text: string; under: string | null }[];
}
export interface NotesCopy {
  title: string;
  about: string;
  sections: CopySection[];
}

export const KIND_TITLE: Record<PointKind, string> = {
  question: 'What they asked',
  answer: 'What you said',
  next_step: 'Next steps',
  follow_up: 'To follow up',
  pay: 'About the pay',
  process: 'How they hire',
  role: 'About the role',
  team: 'About the team',
  went_well: 'What landed well',
  prepare: 'To get ready for the next round',
  practice: 'Practice for next time',
};
export const KIND_ORDER = Object.keys(KIND_TITLE) as PointKind[];

/** Who a line is from, in the person's own words where they gave them. */
export const whoSaid = (
  entry: Extract<TranscriptEntry, { type: 'turn' }>,
  othersName: string | null,
): string =>
  entry.speaker === 'Others' ? (entry.name ?? othersName ?? 'Others') : entry.speaker;

export function copyOf(notes: NotesView, parts: CopyPart[]): NotesCopy {
  const sections: CopySection[] = [];
  if (parts.includes('summary')) {
    for (const kind of KIND_ORDER) {
      const points = notes.points.filter((point) => point.kind === kind);
      if (points.length === 0) continue;
      sections.push({
        title: KIND_TITLE[kind],
        lines: points.map((point) => ({
          lead: formatClock(point.quoteAtMs),
          text: point.dueOn ? `${point.text} (${writeDay(point.dueOn)})` : point.text,
          under: point.answer ? `You answered: ${point.answer.text}` : null,
        })),
      });
    }
  }
  if (parts.includes('own') && notes.marks.length > 0) {
    sections.push({
      title: 'My own notes',
      lines: notes.marks.map((mark) => ({
        lead: mark.atMs === null ? null : formatClock(mark.atMs),
        text: mark.text,
        under: null,
      })),
    });
  }
  if (parts.includes('words')) {
    const turns = notes.transcript.flatMap((entry) =>
      entry.type === 'turn' && entry.mark === null
        ? [
            {
              lead: formatClock(entry.atMs),
              text: `${whoSaid(entry, notes.othersName)}: ${entry.text}`,
              under: null,
            },
          ]
        : [],
    );
    if (turns.length > 0) sections.push({ title: 'Transcript', lines: turns });
  }
  return {
    title: notes.companyName ? `${notes.roleTitle}, ${notes.companyName}` : 'Interview notes',
    about: `${writeMoment(notes.startedAt)}. Written by a machine from what was said. Names and numbers can be wrong.`,
    sections,
  };
}

export const copyAsText = ({ title, about, sections }: NotesCopy): string =>
  [
    title,
    about,
    ...sections.map(
      (section) =>
        `${section.title}\n${section.lines
          .map(
            ({ lead, text, under }) =>
              `${lead ? `${lead}  ` : ''}${text}${under ? `\n      ${under}` : ''}`,
          )
          .join('\n')}`,
    ),
  ].join('\n\n');
