import { foldKey, MAX_OWN_CHARS, OWN_SHAPE, propertyOf, realShape, type Shape } from './shape';

/**
 * What a person pastes back from a chat: JSON, alone, in a code block or with words around it,
 * or the same parts under plain headings. Returns loose data; `readShape` decides if it is right.
 */

export type Pasted = { value: unknown } | { error: string };

const EMPTY = 'Paste what your AI wrote first.';
const TOO_LONG = `That is longer than a pitch can be (${MAX_OWN_CHARS.toLocaleString('en-IN')} characters). Paste only your AI’s last answer.`;
const CUT_SHORT =
  'The answer stops in the middle. Ask your AI to write the whole answer again, then copy all of it.';
const NOT_A_PITCH =
  'We could not find a pitch in that. Copy your AI’s whole answer, from the first line to the last.';

/** The outermost {…} that starts at `from`, minding text in quotes. Null: it never closes. */
function blockAt(text: string, from: number): string | null {
  let depth = 0;
  let isInText = false;
  for (let at = from; at < text.length; at += 1) {
    const char = text[at];
    if (isInText) {
      if (char === '\\') at += 1;
      else if (char === '"') isInText = false;
    } else if (char === '"') isInText = true;
    else if (char === '{') depth += 1;
    else if (char === '}') {
      depth -= 1;
      if (depth === 0) return text.slice(from, at + 1);
    }
  }
  return null;
}

/** Curly quotes around names and values, as a chat window may show them. */
const straightQuotes = (text: string) =>
  text.replace(/([{[,:]\s*)[\u201c\u201d]/g, '$1"').replace(/[\u201c\u201d](\s*[,:}\]])/g, '"$1');

/** Line breaks inside a text and a comma after the last item: both are common and harmless. */
function tolerant(text: string): string {
  let out = '';
  let isInText = false;
  for (let at = 0; at < text.length; at += 1) {
    const char = text[at] as string;
    if (isInText) {
      if (char === '\\') {
        out += char + (text[at + 1] ?? '');
        at += 1;
        continue;
      }
      if (char === '"') isInText = false;
      out += char === '\n' || char === '\r' || char === '\t' ? ' ' : char;
    } else {
      if (char === '"') isInText = true;
      if (char === ',' && /^\s*[}\]]/.test(text.slice(at + 1, at + 200))) continue;
      out += char;
    }
  }
  return out;
}

function parseLoose(text: string): unknown {
  try {
    return JSON.parse(text);
  } catch {
    try {
      return JSON.parse(tolerant(text));
    } catch {
      return undefined;
    }
  }
}

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value);
/** How many of the parts of a pitch, or a list of fixes, are in it. */
const partsIn = (value: unknown): number =>
  isRecord(value)
    ? Object.keys(value).filter((key) => key === 'fixes' || propertyOf(OWN_SHAPE, key)).length
    : 0;

function fromJson(text: string): { value: unknown } | 'cut' | null {
  let best: { value: unknown; parts: number } | null = null;
  let isCut = false;
  for (const version of [text, straightQuotes(text)]) {
    let from = version.indexOf('{');
    // A few starts are enough: a chat's words before the answer hold few braces.
    for (let tries = 0; from >= 0 && tries < 20; tries += 1) {
      const block = blockAt(version, from);
      if (block === null) {
        isCut = true;
        break;
      }
      let value = parseLoose(block);
      // Wrapped once more: {"pitch": {…}}.
      if (isRecord(value) && partsIn(value) === 0) {
        const [inner] = Object.values(value);
        if (Object.keys(value).length === 1 && partsIn(inner) > 0) value = inner;
      }
      const parts = partsIn(value);
      if (parts > (best?.parts ?? 0)) best = { value, parts };
      from = version.indexOf('{', from + block.length);
    }
    if (best) return { value: best.value };
  }
  return isCut && /"\s*(email|topics|caseStudy|fixes)\s*"/i.test(straightQuotes(text))
    ? 'cut'
    : null;
}

// ---------------------------------------------------------------------------
// Plain headings
// ---------------------------------------------------------------------------

interface Open {
  shape: Shape;
  /** Of a list of records: the list, whose last one is being filled. */
  list: Record<string, unknown>[] | null;
  record: Record<string, unknown>;
}

const MARKS = /^[\s>#*_\-•–]*(?:\d{1,2}[.)]\s+)?[*_]*/;

/** "## Case study", "**Subject:** text", "- headline: text": a name of a part, and what follows. */
function nameOf(line: string): { name: string; rest: string } | null {
  const bare = line.replace(MARKS, '');
  const labelled = /^([A-Za-z][A-Za-z _]{0,24}?)[*_]*\s*:[*_]*\s*(.*)$/.exec(bare);
  if (labelled) return { name: labelled[1] as string, rest: labelled[2] as string };
  const isHeading = /^\s*(#|\*\*)/.test(line);
  const name = bare.replace(/[*_#:\s]+$/g, '');
  return isHeading && /^[A-Za-z][A-Za-z _]{0,24}$/.test(name) ? { name, rest: '' } : null;
}

function fromHeadings(text: string): Record<string, unknown> | null {
  const root: Open = { shape: OWN_SHAPE, list: null, record: {} };
  const stack: Open[] = [root];
  /** Where the lines without a name go. */
  let field: { record: Record<string, unknown>; key: string; shape: Shape } | null = null;

  const put = (words: string) => {
    if (!field || !words) return;
    const { record, key, shape } = field;
    if (shape.type === 'array') (record[key] as unknown[]).push(words);
    else record[key] = record[key] ? `${String(record[key])} ${words}` : words;
  };

  const open = (name: string): boolean => {
    for (let at = stack.length - 1; at >= 0; at -= 1) {
      const level = stack[at] as Open;
      const known = propertyOf(level.shape, name);
      if (!known) continue;
      const [key, given] = known;
      if (key in level.record) {
        // The same name again: the next one of a list, or a part further out.
        if (!level.list) continue;
        level.record = {};
        level.list.push(level.record);
      }
      stack.length = at + 1;
      const shape = realShape(given);
      field = null;
      if (shape.type === 'object') {
        const record: Record<string, unknown> = {};
        level.record[key] = record;
        stack.push({ shape, list: null, record });
      } else if (shape.type === 'array' && realShape(shape.items ?? {}).type === 'object') {
        const list: Record<string, unknown>[] = [{}];
        level.record[key] = list;
        stack.push({
          shape: realShape(shape.items ?? {}),
          list,
          record: list[0] as Record<string, unknown>,
        });
      } else {
        level.record[key] = shape.type === 'array' ? [] : '';
        field = { record: level.record, key, shape };
      }
      return true;
    }
    return false;
  };

  for (const line of text.split(/\r?\n/)) {
    if (line.trim() === '' || /^\s*(```|---)/.test(line)) continue;
    const named = nameOf(line);
    if (named && open(named.name)) put(named.rest.trim());
    else if (field)
      put(
        line
          .replace(MARKS, '')
          .replace(/[*_]+$/, '')
          .trim(),
      );
  }
  // A heading with nothing under it is an empty list, not a list of nothing.
  const lists: unknown[] = [root.record];
  for (const item of lists) {
    if (typeof item !== 'object' || item === null) continue;
    for (const [key, inner] of Object.entries(item)) {
      if (Array.isArray(inner)) {
        (item as Record<string, unknown>)[key] = inner.filter(
          (one) => typeof one !== 'object' || Object.keys(one as object).length > 0,
        );
      }
      lists.push(...(Array.isArray(inner) ? (inner as unknown[]) : [inner]));
    }
  }
  return foldKey(Object.keys(root.record).join('')).includes('email') ? root.record : null;
}

export function readPasted(input: unknown): Pasted {
  if (typeof input !== 'string' || input.trim() === '') return { error: EMPTY };
  if (input.length > MAX_OWN_CHARS) return { error: TOO_LONG };
  const text = input.replace(/\u00a0/g, ' ');
  const json = fromJson(text);
  if (json === 'cut') return { error: CUT_SHORT };
  if (json) return json;
  const headed = fromHeadings(text);
  return headed ? { value: headed } : { error: NOT_A_PITCH };
}
