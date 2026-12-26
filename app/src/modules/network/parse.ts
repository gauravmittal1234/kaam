import { errors } from '@/lib/errors';
import { FIELD_MAX, MAX_CONNECTION_ROWS, MAX_PREAMBLE_ROWS, type ImportFormat } from './constants';
import { safeLinkedInUrl } from './linkedin';

/**
 * Reading the Connections file from a candidate's own LinkedIn data export. Every cell
 * is untrusted text: it is cut to length, stripped of control characters, and kept as
 * text. Nothing in it is run, and a missing value stays missing. An email column is
 * recognised so that it can be dropped: no address ever leaves this function.
 */

export interface ParsedConnection {
  firstName: string;
  lastName: string;
  /** An https linkedin.com profile address, or null. */
  profileUrl: string | null;
  /** YYYY-MM-DD, or null when the file has no date we can read. */
  connectedOn: string | null;
  company: string | null;
  position: string | null;
  /** How a later upload finds the same person: the address, else name and date. */
  matchKey: string;
}

export interface ParsedFile {
  /** with_company: the file has a company or position column. names_only: it has neither. */
  format: ImportFormat;
  rows: ParsedConnection[];
  /** Rows left out: no name, or the same person again. */
  skipped: number;
  hadEmailColumn: boolean;
}

const NOT_CSV =
  'That file is not a connections CSV. Upload the file called Connections.csv from your LinkedIn export.';

/** Split CSV text into rows of cells. Quotes, doubled quotes, and line breaks inside quotes. */
function splitCsv(text: string, maxRows: number): string[][] {
  const rows: string[][] = [];
  let row: string[] = [];
  let cell = '';
  let quoted = false;
  const endRow = () => {
    row.push(cell);
    cell = '';
    rows.push(row);
    row = [];
    if (rows.length > maxRows) {
      throw errors.validation(
        `That file has too many rows. The most Rolish reads is ${MAX_CONNECTION_ROWS.toLocaleString('en-IN')}.`,
      );
    }
  };
  for (let i = 0; i < text.length; i++) {
    const char = text[i] as string;
    if (quoted) {
      if (char === '"') {
        if (text[i + 1] === '"') {
          cell += '"';
          i++;
        } else quoted = false;
      } else cell += char;
    } else if (char === '"' && cell === '') quoted = true;
    else if (char === ',') {
      row.push(cell);
      cell = '';
    } else if (char === '\n') endRow();
    else if (char === '\r') {
      if (text[i + 1] === '\n') i++;
      endRow();
    } else cell += char;
  }
  // A quote that never closes swallows every row after it. Reading on would drop those
  // people and mark them as gone, so the file is refused.
  if (quoted) {
    throw errors.validation(
      'That file ends in the middle of a quoted value, so it may have been cut short or changed. Download it from LinkedIn again and upload it as it is.',
    );
  }
  if (cell !== '' || row.length > 0) endRow();
  return rows;
}

/** Anything shaped like an email address, with the brackets often put around one. */
const ADDRESS = /[<([]?[^\s@＠<>()[\],;:"]+[@＠][^\s@＠<>()[\],;:"]+\.[^\s@＠<>()[\],;:"]+[>)\]]?/g;

/** One cell as plain text: no control characters, no address, single spaces, cut to `max`. */
function clean(value: string | undefined, max: number): string {
  return (value ?? '')
    .normalize('NFC')
    .replace(/[\u0000-\u001f\u007f-\u009f\u200b-\u200f\u2028-\u202e\u2066-\u2069\ufeff]+/g, ' ')
    .replace(ADDRESS, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, max);
}

const COLUMNS = {
  firstName: ['first name', 'firstname'],
  lastName: ['last name', 'lastname'],
  url: ['url', 'profile url', 'linkedin url'],
  email: ['email address', 'email', 'e-mail address'],
  company: ['company'],
  position: ['position', 'title'],
  connectedOn: ['connected on', 'connected'],
} as const;
type Column = keyof typeof COLUMNS;

function readHeader(row: string[]): Partial<Record<Column, number>> | null {
  const found: Partial<Record<Column, number>> = {};
  row.forEach((cell, index) => {
    const name = clean(cell, 40).toLowerCase();
    for (const column of Object.keys(COLUMNS) as Column[]) {
      if ((COLUMNS[column] as readonly string[]).includes(name) && found[column] === undefined) {
        found[column] = index;
      }
    }
  });
  return found.firstName !== undefined || found.lastName !== undefined ? found : null;
}

const MONTHS = ['jan', 'feb', 'mar', 'apr', 'may', 'jun', 'jul', 'aug', 'sep', 'oct', 'nov', 'dec'];

/** "12 Jan 2024" or "2024-01-12" as YYYY-MM-DD. Anything else, or a day that does not exist: null. */
function readDate(value: string): string | null {
  let year: number;
  let month: number;
  let day: number;
  const worded = /^(\d{1,2})[ -]([A-Za-z]{3})[A-Za-z]*[ -,]+(\d{4})$/.exec(value);
  const iso = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value);
  if (worded) {
    day = Number(worded[1]);
    month = MONTHS.indexOf((worded[2] as string).toLowerCase()) + 1;
    year = Number(worded[3]);
  } else if (iso) {
    [year, month, day] = [Number(iso[1]), Number(iso[2]), Number(iso[3])];
  } else return null;
  if (month < 1 || year < 1990 || year > 2100) return null;
  const date = new Date(Date.UTC(year, month - 1, day));
  if (date.getUTCMonth() !== month - 1 || date.getUTCDate() !== day) return null;
  return date.toISOString().slice(0, 10);
}

export function parseConnectionsFile(bytes: Uint8Array): ParsedFile {
  if (bytes.byteLength === 0) throw errors.validation('That file is empty.');
  if (bytes[0] === 0x50 && bytes[1] === 0x4b) {
    throw errors.validation(
      'That is the zip file LinkedIn sent. Open it and upload the file called Connections.csv from inside it.',
    );
  }
  let text: string;
  try {
    text = new TextDecoder('utf-8', { fatal: true }).decode(bytes);
  } catch {
    throw errors.validation(NOT_CSV);
  }
  if (text.includes('\u0000') || text.startsWith('%PDF')) throw errors.validation(NOT_CSV);
  if (text.charCodeAt(0) === 0xfeff) text = text.slice(1);

  // Room for the notes above the header, the header and blank lines.
  const table = splitCsv(text, MAX_CONNECTION_ROWS + MAX_PREAMBLE_ROWS + 1);
  let header: Partial<Record<Column, number>> | null = null;
  let headerAt = -1;
  for (let i = 0; i < Math.min(table.length, MAX_PREAMBLE_ROWS); i++) {
    header = readHeader(table[i] as string[]);
    if (header) {
      headerAt = i;
      break;
    }
  }
  if (!header) {
    throw errors.validation(
      'That file has no "First Name" and "Last Name" columns, so it is not a LinkedIn connections file. Upload Connections.csv from your LinkedIn export.',
    );
  }
  const at = header;
  const cell = (row: string[], column: Column, max: number) =>
    at[column] === undefined ? '' : clean(row[at[column]], max);

  const body = table.slice(headerAt + 1).filter((row) => row.some((value) => value.trim() !== ''));
  if (body.length > MAX_CONNECTION_ROWS) {
    throw errors.validation(
      `That file has too many rows. The most Rolish reads is ${MAX_CONNECTION_ROWS.toLocaleString('en-IN')}.`,
    );
  }
  const rows: ParsedConnection[] = [];
  const seen = new Set<string>();
  let skipped = 0;
  for (const row of body) {
    const firstName = cell(row, 'firstName', FIELD_MAX.name);
    const lastName = cell(row, 'lastName', FIELD_MAX.name);
    if (!firstName && !lastName) {
      skipped++;
      continue;
    }
    const profileUrl = safeLinkedInUrl(cell(row, 'url', 400));
    const connectedOn = readDate(cell(row, 'connectedOn', 40));
    const matchKey =
      profileUrl ?? `name:${`${firstName} ${lastName}`.trim().toLowerCase()}|${connectedOn ?? ''}`;
    if (seen.has(matchKey)) {
      skipped++;
      continue;
    }
    seen.add(matchKey);
    rows.push({
      firstName,
      lastName,
      profileUrl,
      connectedOn,
      company: cell(row, 'company', FIELD_MAX.company) || null,
      position: cell(row, 'position', FIELD_MAX.position) || null,
      matchKey,
    });
  }
  if (rows.length === 0) throw errors.validation('That file has no connections in it.');
  return {
    format: at.company !== undefined || at.position !== undefined ? 'with_company' : 'names_only',
    rows,
    skipped,
    hadEmailColumn: at.email !== undefined,
  };
}

/**
 * One cell for any CSV Rolish writes later from this data. A value that a spreadsheet
 * would run as a formula (it starts with = + - or @, possibly after spaces) gets a
 * leading apostrophe so it is read as text. No export exists yet; when one is written
 * it must use this.
 */
export function toCsvCell(value: string): string {
  const safe = /^[\s]*[=+\-@]/.test(value) ? `'${value}` : value;
  return /[",\r\n]/.test(safe) ? `"${safe.replace(/"/g, '""')}"` : safe;
}
