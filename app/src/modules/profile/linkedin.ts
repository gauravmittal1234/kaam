import { splitCsv } from '@/lib/csv';
import { errors } from '@/lib/errors';
import { listZip, looksLikeZip } from '@/lib/zip';
import type { AiResume } from './types';

/**
 * Reading a person's own LinkedIn data export into the same draft a resume becomes. Plain rules,
 * no AI, and nothing is ever fetched from LinkedIn: the person downloads the file and gives it
 * to us. Four files are looked at (Profile, Positions, Education, Skills); from Profile only the
 * name, headline, summary and place are taken. The birth date, home address and everything else
 * in the export are never read out of it, and the export itself is not kept.
 */

export const MAX_LINKEDIN_BYTES = 15 * 1024 * 1024;
export const MAX_LINKEDIN_FILES = 4;
const MAX_CSV_BYTES = 2 * 1024 * 1024;
const MAX_ROWS = 2000;

const NOT_THIS =
  'There is no profile in that file. Upload the zip LinkedIn sent you, or Profile.csv, Positions.csv, Education.csv and Skills.csv from inside it.';
const DAMAGED = 'That zip file could not be opened. Download it from LinkedIn again.';

type Part = 'profile' | 'positions' | 'education' | 'skills';
/** A file is known by its columns, not by its name. */
const COLUMNS: Record<Part, string[]> = {
  profile: ['first name', 'last name', 'headline'],
  positions: ['company name', 'title', 'started on'],
  education: ['school name', 'degree name'],
  skills: ['name'],
};
const WANTED = /(?:^|\/)(profile|positions|education|skills)\.csv$/i;

type Row = (column: string) => string;

const clean = (value: string) =>
  value
    .normalize('NFC')
    .replace(/\r\n?/g, '\n')
    .replace(
      /[\u0000-\u0009\u000b-\u001f\u007f-\u009f\u200b\u200e\u200f\u202a-\u202e\u2066-\u2069\ufeff]+/g,
      ' ',
    )
    .replace(/[^\S\n]+/g, ' ')
    .trim();

function readCsv(bytes: Uint8Array): { part: Part; rows: Row[] } | null {
  let text: string;
  try {
    text = new TextDecoder('utf-8', { fatal: true }).decode(bytes);
  } catch {
    return null;
  }
  if (text.includes('\u0000')) return null;
  const table = splitCsv(text.replace(/^\ufeff/, ''), {
    maxRows: MAX_ROWS,
    tooMany: 'That file has too many rows to be a profile.',
    cutShort:
      'That file ends in the middle of a value, so it may have been cut short. Download it from LinkedIn again.',
  });
  const header = (table[0] ?? []).map((cell) => clean(cell).toLowerCase());
  const part = (Object.keys(COLUMNS) as Part[]).find((name) =>
    name === 'skills'
      ? header.length === 1 && header[0] === 'name'
      : COLUMNS[name].every((column) => header.includes(column)),
  );
  if (!part) return null;
  const rows = table
    .slice(1)
    .filter((cells) => cells.some((cell) => cell.trim() !== ''))
    .map((cells): Row => {
      return (column) => clean(cells[header.indexOf(column)] ?? '');
    });
  return { part, rows };
}

const MONTHS = ['jan', 'feb', 'mar', 'apr', 'may', 'jun', 'jul', 'aug', 'sep', 'oct', 'nov', 'dec'];

/** "Mar 2022", "March 2022", "2022" or "2022-03". */
function monthOf(value: string): { year: number | null; month: number | null } {
  const year = /\b(19|20)\d\d\b/.exec(value)?.[0];
  if (!year) return { year: null, month: null };
  const word = /[a-z]{3}/i.exec(value)?.[0].toLowerCase();
  const number = /^\d{4}-(\d{2})/.exec(value)?.[1];
  const month = word ? MONTHS.indexOf(word) + 1 : Number(number ?? 0);
  return { year: Number(year), month: month >= 1 && month <= 12 ? month : null };
}

const BULLET = /^\s*(?:[•●▪◦‣·*–—-]|\d{1,2}[.)])\s+/;
const LONG_LINE = 300;

/** A job's description as lines: one for each line or bullet, a long paragraph by sentence. */
export function descriptionLines(text: string): string[] {
  return text
    .split(/\n+|\s(?=[•●▪]\s)/)
    .map((line) => line.replace(BULLET, '').trim())
    .flatMap((line) =>
      line.length > LONG_LINE ? line.split(/(?<=[.!?])\s+(?=[\p{Lu}\d])/u) : [line],
    )
    .filter((line) => /[\p{L}\d]/u.test(line));
}

/** The export as a reading of a resume, with the text it was read from. */
export function readLinkedInExport(files: Uint8Array[]): { reading: AiResume; text: string } {
  if (files.length === 0 || files.every((file) => file.byteLength === 0)) {
    throw errors.validation('Choose the file LinkedIn sent you.');
  }
  const found = new Map<Part, Row[]>();
  for (const bytes of files.slice(0, MAX_LINKEDIN_FILES)) {
    let tables: Uint8Array[] = [bytes];
    if (looksLikeZip(bytes)) {
      const entries = listZip(bytes);
      if (!entries) throw errors.validation(DAMAGED);
      tables = entries
        .filter((entry) => WANTED.test(entry.name))
        .slice(0, 8)
        .map((entry) => entry.read(MAX_CSV_BYTES))
        .filter((content) => content !== null);
    } else if (bytes.byteLength > MAX_CSV_BYTES) throw errors.validation(NOT_THIS);
    for (const table of tables) {
      const read = readCsv(table);
      if (read && !found.has(read.part)) found.set(read.part, read.rows);
    }
  }
  if (found.size === 0) throw errors.validation(NOT_THIS);

  const text: string[] = [];
  /** Put a line in the text the draft quotes from, and hand it back as the quote. */
  const quoted = (line: string) => {
    text.push(line);
    return line.slice(0, 600);
  };
  const field = (value: string) => (value ? { value, source: quoted(value) } : null);

  const profile = found.get('profile')?.[0];
  const reading: AiResume = {
    readable: true,
    fullName: field(
      profile ? [profile('first name'), profile('last name')].filter(Boolean).join(' ') : '',
    ),
    headline: field(profile?.('headline').replace(/\n/g, ' ') ?? ''),
    location: field(profile?.('geo location') ?? ''),
    summary: field(profile?.('summary') ?? ''),
    experience: [],
    education: [],
    skills: [],
  };
  for (const row of found.get('positions') ?? []) {
    const company = row('company name');
    const title = row('title');
    if (!company || !title) continue;
    const start = monthOf(row('started on'));
    const end = monthOf(row('finished on'));
    const isCurrent = row('finished on') === '';
    const source = quoted(
      [
        title,
        company,
        row('location'),
        [row('started on'), row('finished on')].filter(Boolean).join(' to '),
      ]
        .filter(Boolean)
        .join(', '),
    );
    reading.experience.push({
      company,
      title,
      location: row('location') || null,
      startYear: start.year,
      startMonth: start.month,
      endYear: end.year,
      endMonth: end.month,
      isCurrent,
      source,
      highlights: descriptionLines(row('description')).map((line) => ({
        text: line,
        source: quoted(line),
      })),
    });
  }
  for (const row of found.get('education') ?? []) {
    const institution = row('school name');
    if (!institution) continue;
    const degree = row('degree name');
    reading.education.push({
      institution,
      degree: degree || null,
      fieldOfStudy: null,
      startYear: monthOf(row('start date')).year,
      endYear: monthOf(row('end date')).year,
      source: quoted(
        [degree, institution, [row('start date'), row('end date')].filter(Boolean).join(' to ')]
          .filter(Boolean)
          .join(', '),
      ),
    });
  }
  for (const row of found.get('skills') ?? []) {
    const name = row('name');
    if (name) reading.skills.push({ name, source: quoted(name) });
  }
  return { reading, text: text.join('\n') };
}
