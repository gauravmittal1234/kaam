import { startsWithDeed } from '../deeds';
import type { PdfRow } from './pdf';

/**
 * A resume as whole lines, each with the kind of section it stands in. Only spaces and the bullet
 * in front are changed, so that a line can be quoted as the person wrote it.
 */

/** done: jobs, projects, results. skills: a list of names. other: about the person, or schooling. */
export type Section = 'done' | 'skills' | 'other';
export interface ResumeLine {
  text: string;
  /** Null: under no heading we know. */
  section: Section | null;
}

const MAX_LINES = 1500;
/** Symbol fonts keep their bullets in the private range. */
const BULLET = /^\s*(?:[•●▪■◦○‣⁃∙·➢➤►✓✔❖*\uf000-\uf0ff]|[-–—](?=\s)|o(?=\s+[A-Z]))\s*/u;
const ONLY_BULLET = /^\s*(?:[•●▪■◦○‣⁃∙·➢➤►✓✔❖*\uf000-\uf0ff]|[-–—o])\s*$/u;

const HEADINGS: [Section, RegExp][] = [
  [
    'done',
    /^(?:(?:work|professional|employment|relevant|industry|career|internship|project|other|additional|volunteer(?:ing)?|leadership|teaching)\s+)*(?:experiences?|history|employment|internships?|projects?|(?:key |selected |major )?(?:achievements?|accomplishments?|results)|responsibilities|volunteering|what i have done)(?:\s+(?:and|&)\s+(?:projects|achievements|internships|responsibilities))?$/,
  ],
  [
    'skills',
    /^(?:(?:key|core|technical|professional|top|functional|it|computer|soft)\s+)*(?:skills?|competenc(?:y|ies)|expertise|tools|technologies|tech stack|proficienc(?:y|ies)|strengths)(?:\s*(?:and|&|,|\/)\s*(?:tools|skills|technologies|expertise|interests|competencies))*$/,
  ],
  [
    'other',
    /^(?:(?:professional|career|executive|personal|academic|educational|about|my|key|other)\s+)*(?:summary|profile|objective|about|me|education|qualifications?|academics?|background|certifications?|certificates?|courses?|coursework|training|languages?|interests?|hobbies|references?|declaration|contact|details|information|publications?|awards?|honou?rs?|activities|extracurriculars?|extra-?curricular activities)(?:\s*(?:and|&|,|\/)\s*[a-z]+)*$/,
  ],
];

/** What kind of section this line opens, when it is a heading. */
export function headingOf(line: string): Section | null {
  if (line.length > 45) return null;
  // "S K I L L S" is a heading too.
  const text = (/^(?:\S ){3,}\S$/.test(line) ? line.replaceAll(' ', '') : line)
    .toLowerCase()
    .replace(/[:\-–—_|.]+$/, '')
    .trim();
  return HEADINGS.find(([, pattern]) => pattern.test(text))?.[0] ?? null;
}

const clean = (text: string) =>
  text
    .normalize('NFC')
    .replace(/[\u200b-\u200f\u202a-\u202e\u2060-\u2069\ufeff\u00ad]/g, '')
    .replace(/[\u0000-\u001f\u007f-\u009f\s]+/g, ' ')
    .trim();

/** Lines that stand whole: a Word file's paragraphs, or pasted text. */
export function linesOf(raw: string[], isWrapped = false): ResumeLine[] {
  const lines: ResumeLine[] = [];
  let section: Section | null = null;
  let before: string | null = null;
  for (const each of raw.slice(0, MAX_LINES)) {
    const whole = clean(each);
    const text = whole.replace(BULLET, '');
    if (!text) {
      before = null;
      continue;
    }
    const heading = headingOf(text);
    if (heading) {
      section = heading;
      before = null;
      continue;
    }
    // Text copied from a page is cut where the page ended the line.
    const last = lines.at(-1);
    if (isWrapped && last && before && text === whole && goesOn(before, text)) {
      last.text += ` ${text}`;
    } else lines.push({ text, section });
    before = whole;
  }
  return lines;
}

const goesOn = (before: string, text: string) =>
  before.length >= 50 && !/[.!?:;]$/.test(before) && /^[a-z(&%₹]/.test(text);

export const linesOfText = (text: string): ResumeLine[] =>
  linesOf(text.replace(/\r\n?|\u2028|\u2029/g, '\n').split('\n'), true);

/** The line being put together. */
interface Open {
  row: PdfRow;
  line: ResumeLine;
  /** Part of the first row, or a mark of its own in front of it. */
  bullet: 'inside' | 'beside' | null;
  indent: number;
}
/** With no bullets to go by, a line goes on only where it plainly has to. */
const UNFINISHED =
  /(?:[,&(/–-]|\b(?:a|an|the|of|for|in|with|and|or|to|by|on|from|at|into|using))$/i;

/** The rows of a PDF, put back together where the page broke a line. */
export function linesOfPages(pages: PdfRow[][]): ResumeLine[] {
  const lines: ResumeLine[] = [];
  let section: Section | null = null;
  for (const page of pages) {
    const edge = rightEdges(page);
    let last: Open | null = null;
    let bullet: PdfRow | null = null;
    page.slice(0, MAX_LINES).forEach((row, index) => {
      if (ONLY_BULLET.test(row.text)) {
        bullet = row;
        return;
      }
      const whole = clean(row.text);
      const text = whole.replace(BULLET, '');
      const isBullet: boolean =
        text !== whole || (bullet !== null && Math.abs(bullet.y - row.y) < row.height);
      bullet = null;
      if (!text) return;
      // Back up the page: another column, which may stand under no heading at all.
      if (last && row.y > last.row.y + row.height * 3) {
        section = null;
        last = null;
      }
      const heading = isBullet ? null : headingOf(text);
      if (heading) {
        section = heading;
        last = null;
        return;
      }
      if (last && !isBullet && isSameLine(last, row, text, edge(index - 1))) {
        last.line.text += ` ${text}`;
        last.row = row;
        return;
      }
      const line = { text, section };
      lines.push(line);
      last = {
        row,
        line,
        bullet: text !== whole ? 'inside' : isBullet ? 'beside' : null,
        indent: row.x,
      };
    });
  }
  return lines;
}

function isSameLine(last: Open, row: PdfRow, text: string, edge: number): boolean {
  const { row: above } = last;
  const down = above.y - row.y;
  if (down < row.height * 0.5 || down > row.height * 2) return false;
  if (Math.abs(above.height - row.height) > row.height * 0.1) return false;
  if (row.x < last.indent - 1 || row.x > last.indent + row.height * 4) return false;
  if (/^[a-z(&%₹]/.test(text)) return true;
  // The next word would have fitted above: that line had ended.
  const firstWord = (text.split(' ', 1)[0] as string).length * row.height * 0.5;
  if (above.right + firstWord < edge) return false;
  if (last.bullet === 'inside') return row.x > last.indent + 1;
  if (last.bullet === 'beside') return true;
  return !startsWithDeed(text) && UNFINISHED.test(last.line.text);
}

/** How far to the right the rows around this one reach: the width of its column. */
function rightEdges(page: PdfRow[]): (index: number) => number {
  return (index) => {
    const row = page[index];
    if (!row) return 0;
    let right = row.right;
    for (const step of [-1, 1]) {
      let near = row;
      for (let at = index + step; Math.abs(at - index) <= 40; at += step) {
        const other = page[at];
        if (!other) break;
        if (ONLY_BULLET.test(other.text)) continue;
        const isNear =
          Math.abs(other.x - row.x) < 40 &&
          Math.abs(other.y - near.y) < row.height * 5 &&
          Math.abs(other.height - row.height) < row.height * 0.4;
        if (!isNear) break;
        right = Math.max(right, other.right);
        near = other;
      }
    }
    return right;
  };
}
