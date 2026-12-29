import { isHeadingLine, paragraphsOf, resumeLines } from '@/modules/pitch/text';
import { parseStudy, type Study } from '@/modules/study/grammar';
import type { ContactItem, ResumeDocSection, ResumeDocument, ResumeJob } from './types';

/**
 * The approved words of a pitch as documents to lay out. Nothing is added, re-worded or left
 * out: a line that fits no known shape is kept as it is. Only marks that the layout replaces go
 * (the bullet, and the dash and dots between a title, an employer and its dates).
 */

const HEADINGS = ['Summary', 'Experience', 'Education', 'Skills'] as const;
type Heading = (typeof HEADINGS)[number];
const BULLET = /^[•*-]\s+/;
const DASH = / [—–] /;
const DATES =
  /^(?:(?:[A-Z][a-z]{2} )?\d{4}(?: to (?:now|(?:[A-Z][a-z]{2} )?\d{4}))?|(?:from|until) (?:[A-Z][a-z]{2} )?\d{4})$/;

/** "Title — Company · Dates · Place", in whatever part of it is there. */
function jobLine(line: string): ResumeJob {
  const [head = '', ...rest] = line.split(' · ');
  const at = DASH.exec(head);
  const datesAt = rest.findIndex((part) => DATES.test(part));
  const dates = datesAt < 0 ? null : (rest[datesAt] as string);
  const others = rest.filter((_, index) => index !== datesAt);
  return {
    title: at ? head.slice(0, at.index) : head,
    company: at ? head.slice(at.index + at[0].length) : null,
    dates,
    location: others.length > 0 ? others.join(' · ') : null,
    points: [],
  };
}

function section(heading: Heading, lines: string[]): ResumeDocSection | null {
  if (lines.length === 0) return null;
  if (heading === 'Summary') return { kind: 'summary', title: heading, paragraphs: lines };
  if (heading === 'Skills') {
    const skills = lines
      .flatMap((line) => line.replace(BULLET, '').split(/,\s+/))
      .filter((name) => name !== '');
    return { kind: 'skills', title: heading, skills };
  }
  if (heading === 'Education') {
    return {
      kind: 'education',
      title: heading,
      entries: lines.map((line) => {
        const { title, company, dates, location } = jobLine(line.replace(BULLET, ''));
        return {
          title,
          place: [company, location].filter(Boolean).join(' · ') || null,
          dates,
        };
      }),
    };
  }
  const jobs: ResumeJob[] = [];
  for (const line of lines) {
    const job = jobs.at(-1);
    if (!BULLET.test(line)) jobs.push(jobLine(line));
    else if (job) job.points.push(line.replace(BULLET, ''));
    else {
      jobs.push({
        title: line.replace(BULLET, ''),
        company: null,
        dates: null,
        location: null,
        points: [],
      });
    }
  }
  return { kind: 'experience', title: heading, jobs };
}

/** The approved resume text of a pitch, with the contact line approved beside it. */
export function resumeFromPitch(body: string, contact: ContactItem[] = []): ResumeDocument {
  const [name = '', ...lines] = resumeLines(body);
  const top: string[] = [];
  const groups: { heading: Heading; lines: string[] }[] = [];
  for (const line of lines) {
    const heading = HEADINGS.find((known) => known === line);
    if (heading) groups.push({ heading, lines: [] });
    else (groups.at(-1)?.lines ?? top).push(line);
  }
  const [headline = null, ...others] = top;
  return {
    name,
    headline,
    contact,
    sections: [
      ...(others.length > 0 ? [{ kind: 'text' as const, title: '', lines: others }] : []),
      ...groups.map((group) => section(group.heading, group.lines)).filter((part) => part !== null),
    ],
  };
}

export interface CaseStudyDocument {
  title: string | null;
  author: string;
  /** How the candidate can be reached, as approved. Drawn on a structured study only. */
  contact: ContactItem[];
  /** Null: an older case study, or one written as plain text. `blocks` then holds its words. */
  study: Study | null;
  blocks: { kind: 'heading' | 'paragraph'; text: string }[];
}

export function caseStudyFromPitch(study: {
  title: string | null;
  body: string;
  author: string;
  contact?: ContactItem[];
}): CaseStudyDocument {
  const parsed = parseStudy(study.body);
  return {
    title: study.title?.trim() || null,
    author: study.author,
    contact: study.contact ?? [],
    study: parsed,
    blocks: (parsed ? [] : paragraphsOf(study.body)).map((text) => ({
      kind: isHeadingLine(text) ? ('heading' as const) : ('paragraph' as const),
      text,
    })),
  };
}
