import type { ResumeDocSection, ResumeDocument, ResumeFormat } from './types';

/**
 * About how many A4 pages a resume fills, from its text and each format's own type sizes. Used
 * while someone is choosing, where making the real file on every change would be slow. It is
 * checked against real files in the tests, and always shown with the word "about".
 */

interface Measure {
  /** Points of height a page offers, and of width a line has. */
  height: number;
  width: number;
  size: number;
  leading: number;
  head: number;
  /** Heading of a section with the space around it. */
  heading: number;
  /** Space after a job, and after a line under it. */
  jobGap: number;
  pointGap: number;
}

export const MEASURE: Record<ResumeFormat, Measure> = {
  classic: {
    height: 754,
    width: 507,
    size: 10,
    leading: 14.2,
    head: 72,
    heading: 34,
    jobGap: 10,
    pointGap: 2.5,
  },
  modern: {
    height: 762,
    width: 338,
    size: 9.8,
    leading: 13.9,
    head: 96,
    heading: 32,
    jobGap: 10,
    pointGap: 2.5,
  },
  compact: {
    height: 786,
    width: 531,
    size: 8.8,
    leading: 11.7,
    head: 40,
    heading: 23,
    jobGap: 5,
    pointGap: 1,
  },
  impact: {
    height: 754,
    width: 507,
    size: 10,
    leading: 14.2,
    head: 80,
    heading: 34,
    jobGap: 10,
    pointGap: 2.5,
  },
};
/** The average width of a letter, as a share of the type size. */
const LETTER = 0.515;
const SIDE_WIDTH = 140;

function linesOf(text: string, width: number, size: number): number {
  return Math.max(1, Math.ceil((text.length * size * LETTER) / width));
}

function sectionHeight(section: ResumeDocSection, m: Measure, width: number): number {
  const text = (value: string, less = 0) => linesOf(value, width - less, m.size) * m.leading;
  const sum = <T>(items: T[], height: (item: T) => number) =>
    items.reduce((total, item) => total + height(item), 0);
  switch (section.kind) {
    case 'summary':
      return m.heading + sum(section.paragraphs, (value) => text(value) + 2);
    case 'results':
      return m.heading + 16 + sum(section.items, (item) => text(item.text, 30) + m.leading + 5);
    case 'experience':
      return (
        m.heading +
        sum(
          section.jobs,
          (job) =>
            m.leading * (m.size < 9 ? 1 : 2) +
            m.jobGap +
            sum(job.points, (point) => text(point, 12) + m.pointGap),
        )
      );
    case 'education':
      return (
        m.heading + sum(section.entries, () => m.leading * (m.size < 9 ? 1 : 2) + m.jobGap / 2)
      );
    case 'skills':
      return m.heading + text(section.skills.join(', '));
    case 'text':
      return m.heading + sum(section.lines, (value) => text(value));
  }
}

export function estimatePages(document: ResumeDocument, format: ResumeFormat): number {
  const m = MEASURE[format];
  let main = m.head;
  let side = m.head + document.contact.length * m.leading;
  for (const section of document.sections) {
    if (format === 'modern' && section.kind === 'skills') {
      side += m.heading + section.skills.length * (m.leading + 2);
    } else if (format === 'modern' && section.kind === 'education') {
      side += sectionHeight(section, m, SIDE_WIDTH) + section.entries.length * m.leading;
    } else main += sectionHeight(section, m, m.width);
  }
  return Math.max(1, Math.ceil(Math.max(main, format === 'modern' ? side : 0) / m.height));
}
