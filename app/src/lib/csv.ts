import { errors } from '@/lib/errors';

export interface CsvLimits {
  maxRows: number;
  /** What to say when there are more rows. */
  tooMany: string;
  /** What to say when a quoted value never ends. */
  cutShort: string;
}

/** Split CSV text into rows of cells. Quotes, doubled quotes, and line breaks inside quotes. */
export function splitCsv(text: string, limits: CsvLimits): string[][] {
  const rows: string[][] = [];
  let row: string[] = [];
  let cell = '';
  let quoted = false;
  const endRow = () => {
    row.push(cell);
    cell = '';
    rows.push(row);
    row = [];
    if (rows.length > limits.maxRows) throw errors.validation(limits.tooMany);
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
  // A quote that never closes swallows every row after it. Reading on would drop those rows
  // without a word, so the file is refused.
  if (quoted) throw errors.validation(limits.cutShort);
  if (cell !== '' || row.length > 0) endRow();
  return rows;
}
