/**
 * What /check takes out of a pasted text before it is sent, in the browser. The server does the
 * same again to whatever reaches it. Of an email address only the domain is left, a phone number
 * becomes a row of x, and a link keeps no more than says which site it is on, or which job it is
 * on a job board we read. Pure and small: no list, no database, safe in the browser.
 */

/** What is read of a long text. */
export const CHECK_CHARS = 20_000;
export const HIDDEN = 'xxx';
export const HIDDEN_PHONE = 'xxxxx xxxxx';
/** No word or link that matters here is longer, and long runs are slow to search. */
const WORD_CHARS = 500;

const BOARD_HOSTS = new Set([
  'boards.greenhouse.io',
  'job-boards.greenhouse.io',
  'jobs.lever.co',
  'jobs.ashbyhq.com',
]);
const CHAT_HOST = /(?:^|\.)(?:wa\.me|whatsapp\.com|t\.me|telegram\.me|telegram\.org)$/;

const LINK =
  /https?:\/\/[^\s<>"“”]+|(?<![@\p{L}\p{N}.-])(?:www\.[^\s<>"“”]+|(?:[a-z0-9-]+\.)+[a-z]{2,24}\/[^\s<>"“”]*)/giu;
const linkEnd = /[).,;:!?\]'’*]+$/;

/** Web addresses in a text, as written, without the full stop after them. */
export const linksIn = (text: string): string[] =>
  [...text.matchAll(LINK)].map(([link]) => link.replace(linkEnd, ''));

function shortLink(link: string): string {
  const scheme = /^https?:\/\//i.exec(link)?.[0] ?? '';
  let url: URL;
  try {
    url = new URL(scheme ? link : `https://${link}`);
  } catch {
    return '';
  }
  const host = url.hostname;
  const base = `${scheme.toLowerCase()}${host}/`;
  if (CHAT_HOST.test(host)) return url.pathname.length > 1 ? `${base}xxxxx` : base;
  const kept = new URLSearchParams();
  const keep = (name: string, shape: RegExp) => {
    const value = url.searchParams.get(name);
    if (value && shape.test(value)) kept.set(name, value);
  };
  keep('gh_jid', /^\d{1,20}$/);
  let path = '';
  if (BOARD_HOSTS.has(host)) {
    // A board's name, "jobs" and the job's number: never the person who applies.
    path = url.pathname.split('/').filter(Boolean).slice(0, 3).join('/');
    keep('for', /^[\w.-]{1,100}$/);
    keep('token', /^\d{1,20}$/);
  }
  return `${base}${path}${kept.size > 0 ? `?${kept}` : ''}`;
}

const AT = /[ \t]{0,3}[[({]\s?(?:at|@)\s?[\])}][ \t]{0,3}/gi;
const DOT = /[ \t]{0,3}[[({]\s?dot\s?[\])}][ \t]{0,3}/gi;
/** A word, and the @ after it if there is one. "ravi @ gmail.com" counts too. */
const BEFORE_AT =
  /[^\s<>"(),;:@[\]]+([ \t]{0,3}@[ \t]{0,3}(?=(?:[a-z0-9-]{1,63}\.){1,8}[a-z])|@)?/giu;
/**
 * Ten digits or more, spaced in any usual way: a phone, an account or an Aadhaar number. A sum
 * after a rupee sign is left, since a request for money is what the check looks for.
 */
const LONG_NUMBER =
  /(?<!\p{Nd})(?:\+?\p{Nd}{10,}|(?<!(?:₹|\brs\.?|\binr)[ \t]{0,2})[+(]{0,2}\p{Nd}(?:[ \t\u00a0().\-–—]{0,3}\p{Nd}){9,})/giu;

const hideContacts = (text: string): string =>
  text
    .replace(/%40/gi, '@')
    .replace(/[＠﹫]/g, '@')
    .replace(AT, '@')
    .replace(DOT, '.')
    .replace(/"[^"\n]{1,64}"(?=@)/g, HIDDEN)
    .replace(BEFORE_AT, (word: string, at: string | undefined) => (at ? `${HIDDEN}@` : word))
    .replace(LONG_NUMBER, HIDDEN_PHONE);

/** Doing it twice changes nothing more. */
export function redact(text: string): string {
  const short = text
    .slice(0, CHECK_CHARS)
    .replace(/\S{501,}/g, (word) => word.slice(0, WORD_CHARS));
  let out = '';
  let from = 0;
  for (const match of short.matchAll(LINK)) {
    const link = match[0].replace(linkEnd, '');
    out += hideContacts(short.slice(from, match.index)) + shortLink(link);
    from = match.index + link.length;
  }
  return (out + hideContacts(short.slice(from))).slice(0, CHECK_CHARS);
}
