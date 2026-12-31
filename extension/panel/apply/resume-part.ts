/**
 * The resume on their Naukri profile: where its file goes, and what the page says of it. NOT SEEN,
 * as all of Naukri: what is assumed comes from public projects, listed in RECIPES.md. Nothing else
 * on the profile is read into Rolish or touched, and nothing here presses anything.
 */
import { all, isSeen, setFile, textOf, until, wait } from './dom';
import { clean } from './details';
import type { Shown, ToProfile } from './messages';
import { isProfile } from './resume-page';
import type { Stop } from './recipe';
import { stopSign } from './signs';

// --- words ------------------------------------------------------------------------------

const FILE = /[^\s/\\:|][^/\\:|]{0,150}?\.(?:pdf|docx?|rtf)(?![\p{L}\p{N}])/iu;
const same = (text: string) =>
  text
    .toLowerCase()
    .trim()
    .replace(/[\s_-]+/g, '-');
/** Other signs between the words, or cut at the end, as Rolish compares them too. */
export function isFileName(shown: string, name: string): boolean {
  const cut = /^(.{8,}?)(?:…|\.{3})$/u.exec(shown.trim());
  return cut ? same(name).startsWith(same(cut[1] ?? '')) : same(shown) === same(name);
}

const MONTHS = 'jan feb mar apr may jun jul aug sep oct nov dec'.split(' ');
const MONTH = '(jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]*\\.?';
const DATES = [
  new RegExp(`\\b${MONTH}\\s+(\\d{1,2})(?:st|nd|rd|th)?,?\\s+(\\d{4})\\b`, 'i'),
  new RegExp(`\\b(\\d{1,2})(?:st|nd|rd|th)?[\\s-]+${MONTH},?[\\s-]+(\\d{4})\\b`, 'i'),
  /\b(\d{1,2})[/.-](\d{1,2})[/.-](\d{4})\b/,
  /\b(today|just now|yesterday|(?:a few|few|\d+|an?) (?:seconds?|minutes?|mins?|hours?|days?|weeks?|months?|years?) ago)\b/i,
];
/** The date in a text, in the page's own words. */
export const dateIn = (text: string): string | null => {
  for (const kind of DATES) {
    const found = kind.exec(text);
    if (found) return found[0];
  }
  return null;
};
const dayIn = (now: Date, timeZone?: string) =>
  new Intl.DateTimeFormat('en-CA', { timeZone, dateStyle: 'short' }).format(now);
/** Whether the page's date is today, here or in India. */
export function isToday(shown: string, now: Date): boolean {
  if (/^(today|just now)$/i.test(shown) || /(seconds?|minutes?|mins?) ago$/i.test(shown)) {
    return true;
  }
  const two = (it: string | number | undefined) => String(it).padStart(2, '0');
  const month = (it = '') => two(MONTHS.indexOf(it.toLowerCase().slice(0, 3)) + 1);
  const [a, b, c] = DATES.slice(0, 3).map((kind) => kind.exec(shown));
  const day = a
    ? `${a[3]}-${month(a[1])}-${two(a[2])}`
    : b
      ? `${b[3]}-${month(b[2])}-${two(b[1])}`
      : c
        ? `${c[3]}-${two(c[2])}-${two(c[1])}`
        : '';
  return day !== '' && [dayIn(now), dayIn(now, 'Asia/Kolkata')].includes(day);
}

// --- where things are ---------------------------------------------------------------------

const BUTTON = /^(update|upload|replace|change)( your| my| a| new)*( resume| cv)$/;
const lower = (text: string) =>
  text
    .toLowerCase()
    .replace(/[^a-z]+/g, ' ')
    .trim();
const wordsOf = (it: HTMLElement) =>
  lower(
    it instanceof HTMLInputElement ? it.value : textOf(it) || (it.getAttribute('aria-label') ?? ''),
  );
const buttons = () =>
  all('button,a,label,[role=button],input[type=button],input[type=submit]').filter(
    (it) => isSeen(it) && BUTTON.test(wordsOf(it)),
  );
const headings = () =>
  all('h1,h2,h3,h4,[role=heading],[class*=title i],[class*=heading i]').filter(
    (it) => isSeen(it) && /^(resume|cv|resume cv)$/.test(lower(textOf(it))),
  );

const takesResume = (it: HTMLInputElement) =>
  !it.disabled && (it.accept === '' || /pdf|doc|application|\*\/\*/i.test(it.accept));
const files = (root: ParentNode = document) =>
  all<HTMLInputElement>('input[type=file]', root).filter(takesResume);
/** The one file field close to this, or null. */
function near(it: HTMLElement): HTMLInputElement | null {
  let box: HTMLElement | null = it;
  for (let up = 0; box && box !== document.body && up < 6; up += 1, box = box.parentElement) {
    const found = files(box);
    if (found.length > 0) return found.length === 1 ? (found[0] ?? null) : null;
  }
  return null;
}
/**
 * The field for the file, found in several ways. They must agree. Null: this is not the page we
 * know, and nothing is put anywhere.
 */
export function fileField(): HTMLInputElement | null {
  const named = files().filter(({ id }) => id === 'attachCV');
  const lazy = files().filter(({ id }) => id === 'lazyAttachCV');
  const byId = named[0] ?? lazy[0];
  if (named.length > 1) return null;
  const others = [
    ...[...buttons(), ...headings()].map(near),
    ...files().filter((it) =>
      /\b(resume|cv)\b/.test(
        lower(`${textOf(it.labels?.[0])} ${it.getAttribute('aria-label') ?? ''}`),
      ),
    ),
  ].filter((it) => it !== null);
  // The two names above are the same thing in two versions of the page.
  const known = [...named, ...lazy];
  const found = new Set(others.filter((it) => !known.includes(it)));
  if (byId) return found.size === 0 ? byId : null;
  return found.size === 1 ? ([...found][0] ?? null) : null;
}

const NOTHING: Shown = { fileName: null, date: null };
/** Texts that stand by themselves, and the title of one that is cut. */
const namesIn = (box: HTMLElement): string[] => {
  const found = all('*', box)
    .filter((it) => it.children.length === 0 && isSeen(it))
    .flatMap((it) => FILE.exec(it.getAttribute('title') || textOf(it))?.[0] ?? []);
  return [...new Set(found)];
};
/** The smallest part of the page that names one file and a date, around what we know of it. */
function part(): HTMLElement | null {
  const field = fileField();
  for (const from of [...buttons(), ...(field ? [field] : []), ...headings()]) {
    let box = from.parentElement;
    for (let up = 0; box && box !== document.body && up < 6; up += 1, box = box.parentElement) {
      const names = namesIn(box);
      if (names.length > 1) break;
      if (names.length === 1 && dateIn(box.innerText)) return box;
    }
  }
  return null;
}
export function shownNow(): Shown {
  const box = part();
  return box ? { fileName: namesIn(box)[0] ?? null, date: dateIn(box.innerText) } : NOTHING;
}

// --- the upload ---------------------------------------------------------------------------

const TAKEN =
  /\b(resume|cv|file)\b.{0,30}\b(uploaded|updated|saved)\b.{0,15}\bsuccess|\b(resume|cv|file)\b.{0,30}\bsuccessfully\b.{0,10}\b(uploaded|updated|saved)|^(successfully uploaded|uploaded successfully)\b/;
const REFUSED =
  /\b(not supported|unsupported|invalid (file|format)|too large|exceeds?|size should|failed|could not|couldnt|unable to|went wrong|try again|error)\b/;
const linesNow = () =>
  document.body.innerText
    .split('\n')
    .map((line) => line.toLowerCase().replace(/[’']/g, '').replace(/\s+/g, ' ').trim())
    .filter((line) => line && line.length < 200);

export type Put = 'taken' | 'refused' | 'quiet';
/**
 * Give the page the file, once, and wait for what it says. Only words that were not there before
 * count. `quiet`: it said nothing, and what it shows after loading again has to say it.
 */
export async function put(input: HTMLInputElement, file: File): Promise<Put | Stop> {
  const before = new Set(linesNow());
  setFile(input, file);
  const heard = await until<Put | Stop>(
    () => {
      const stop = stopSign();
      if (stop) return stop;
      const fresh = linesNow().filter((line) => !before.has(line));
      if (fresh.some((line) => REFUSED.test(line))) return 'refused';
      return fresh.some((line) => TAKEN.test(line)) ? 'taken' : null;
    },
    25_000,
    200,
  );
  return heard ?? 'quiet';
}

/**
 * After the page was loaded again: our file, with today's date. The name can be the same every
 * time, so either the page said that it took this one, or what it shows is not what it showed.
 */
export const isProved = (now: Shown, { name, before, isTaken }: ToProfile, at = new Date()) =>
  now.fileName !== null &&
  now.date !== null &&
  isFileName(now.fileName, name) &&
  isToday(now.date, at) &&
  (isTaken ||
    // What it showed before has to be known, and to be another file or another day.
    (before?.fileName != null &&
      (!isFileName(before.fileName, name) || (before.date !== null && !isToday(before.date, at)))));

/** The page is there: its field for the file, or a sign that the person is needed. */
export async function findField(): Promise<HTMLInputElement | Stop | null> {
  const found = await until(() => stopSign() ?? fileField(), 20_000, 250);
  if (found instanceof HTMLInputElement) {
    // What it shows of the old one may come a moment later than the field.
    await until(() => shownNow().fileName, 4000, 250);
    await wait(300);
    return stopSign() ?? fileField();
  }
  return found;
}

/** Any file named in a place that speaks of this application. Null: none, or ours. */
export function otherResume(places: readonly HTMLElement[], name: string): string | null {
  const names = places.filter(isSeen).flatMap(namesIn);
  return names.find((it) => !isFileName(it, name)) ?? null;
}

/** How this part of the page is built, to copy for us. Nothing of what they wrote on it. */
export function describeProfile(own: readonly string[]): string {
  const say = (text: string) => clean(text, own) || '(no words)';
  const row = (it: HTMLElement) =>
    `- ${it.tagName.toLowerCase()}${it.id ? ` #${it.id}` : ''}${isSeen(it) ? '' : ' (not seen)'}: ${say(wordsOf(it)).slice(0, 60)}`;
  const { fileName, date } = shownNow();
  return [
    'Site: Naukri, profile',
    `Address: ${isProfile(location.pathname) ? 'the profile' : 'another page'}`,
    `Shows a file name: ${fileName ? 'yes' : 'no'}. Shows a date: ${date ?? 'no'}`,
    'File fields:',
    ...all<HTMLInputElement>('input[type=file]')
      .slice(0, 10)
      .map((it) => `- ${it.id ? `#${it.id}` : '(no id)'} accepts ${it.accept || 'all'}`),
    'Buttons:',
    ...all('button,a,label,[role=button],input[type=button],input[type=submit]')
      .filter(
        // A link with their file's name on it is not for us.
        (it) =>
          /\b(resume|cv|upload)\b/.test(wordsOf(it)) &&
          wordsOf(it).length < 60 &&
          !FILE.test(textOf(it)),
      )
      .slice(0, 15)
      .map(row),
  ].join('\n');
}
