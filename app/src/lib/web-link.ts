/** Links that came from outside: a job board, or a hiring user. Safe to import anywhere. */

function parsed(link: string): URL | null {
  try {
    return new URL(link);
  } catch {
    return null;
  }
}

/**
 * An https address that opens the site it reads as. A name or password before the host is
 * refused ("https://known.example@evil.example" opens evil.example), and so are spaces and
 * backslashes, which browsers quietly rewrite.
 */
export function isPlainHttpsLink(link: string): boolean {
  if (/[\s\\\u0000-\u001f\u007f]/.test(link)) return false;
  const url = parsed(link);
  if (!url || url.protocol !== 'https:' || !url.hostname.includes('.')) return false;
  const authority = link.slice('https://'.length).split(/[/?#]/, 1)[0] ?? '';
  return !authority.includes('@');
}

/** The host a link opens, as the browser reads it. Null when it is not a link. */
export function hostOfLink(link: string): string | null {
  return parsed(link)?.hostname || null;
}
