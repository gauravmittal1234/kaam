import { all, isSeen, one, said } from './dom';
import { plain } from './match';

const MAX = 6000;
const ROWS = 80;

/** Without what could be somebody's: addresses, numbers, file names, and what Rolish knows of them. */
export function clean(text: string, own: readonly string[]): string {
  let left = plain(text)
    .replace(/\S+@\S+/g, '…')
    .replace(/\S+\.(pdf|docx?|rtf|odt)\b/gi, '…')
    .replace(/https?:\/\/\S+/gi, '…')
    .replace(/\+?\d[\d\s().-]{3,}\d/g, '…');
  for (const value of own) {
    // A letter of theirs is known by its sentences: its words are everybody's.
    const words = value.split(/[\s,]+/);
    for (const word of [value, ...(words.length > 5 ? [] : words)]) {
      if (word.length < 3) continue;
      const literal = word.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
      left = left.replace(
        new RegExp(`(?<![\\p{L}\\p{N}])${literal}(?![\\p{L}\\p{N}])`, 'giu'),
        '…',
      );
    }
  }
  return left.slice(0, 160);
}

/**
 * How a form is built, so that a person can send it to us when a site has changed: the words over
 * its fields, their kinds and the names of its buttons. Nothing that was typed or chosen.
 */
export function describeForm(root: HTMLElement, site: string, fields: Record<string, string>) {
  // "Yes" or "30" is no one's. Names, companies and places are.
  const own = Object.entries(fields)
    .filter(([key, value]) => key !== 'totalExperience' && /\p{L}{3}/u.test(value))
    .map(([, value]) => value);
  const say = (text: string) => clean(text, own) || '(no words)';
  const seen = new Set<string>();
  const rows = all<HTMLInputElement>('input,select,textarea,[contenteditable=true]', root)
    .filter((it) => it.type !== 'hidden')
    .flatMap((it) => {
      const kind = it.tagName === 'INPUT' ? it.type : it.tagName.toLowerCase();
      const isChoice = kind === 'radio' || kind === 'checkbox';
      const group = isChoice ? it.closest('fieldset,[role=radiogroup],[role=group]') : null;
      const words =
        said(group && (one('legend', group) ?? null)) ||
        said(it.labels?.[0]) ||
        it.getAttribute('aria-label') ||
        it.getAttribute('placeholder') ||
        '';
      const notes = [
        it.required || it.getAttribute('aria-required') === 'true' ? 'required' : '',
        isSeen(it) ? '' : 'not seen',
      ].filter(Boolean);
      const row = `- ${kind}: ${say(words)}${notes.length ? ` (${notes.join(', ')})` : ''}`;
      if (isChoice && seen.has(row)) return [];
      seen.add(row);
      return [row];
    });
  // Words over something that is no field: a choice made of buttons, or a box of the site's own.
  const others = all('label,legend', root)
    .filter(isSeen)
    .map((it) => say(said(it)))
    .filter((words) => !rows.some((row) => row.includes(words)))
    .map((words) => `- ${words}`);
  const buttons = all('button,[role=button],input[type=submit]', root)
    .filter(isSeen)
    .map((it) => `- ${say(said(it) || (it.getAttribute('aria-label') ?? ''))}`);
  const headings = all('h1,h2,h3', root)
    .filter(isSeen)
    .slice(0, 5)
    .map((it) => `- ${say(said(it))}`);
  return [
    `Site: ${site}`,
    ...['Headings:', ...headings],
    ...['Fields:', ...rows.slice(0, ROWS)],
    ...['Other words:', ...[...new Set(others)].slice(0, ROWS)],
    ...['Buttons:', ...[...new Set(buttons)].slice(0, ROWS)],
  ]
    .join('\n')
    .slice(0, MAX);
}
