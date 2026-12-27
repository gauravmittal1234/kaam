/**
 * The only address Rolish will ever open for a connection: an https profile page on
 * linkedin.com. Anything else gives null and nothing is opened. Safe to use in the
 * browser: no server imports.
 */
const SLUG = /^[a-z0-9\-_%.~]{1,150}$/;

export function safeLinkedInUrl(value: string | null | undefined): string | null {
  if (typeof value !== 'string') return null;
  const text = value.trim();
  if (!text || text.length > 400 || !/^[A-Za-z0-9\-._~:/?#[\]@!$&()*+,;=%]+$/.test(text))
    return null;
  let url: URL;
  try {
    url = new URL(text);
  } catch {
    return null;
  }
  if (url.protocol !== 'https:' || url.username || url.password || url.port) return null;
  const host = url.hostname.toLowerCase();
  if (host !== 'linkedin.com' && !host.endsWith('.linkedin.com')) return null;
  const parts = url.pathname.split('/').filter(Boolean);
  if (parts.length !== 2 || parts[0]?.toLowerCase() !== 'in') return null;
  const slug = (parts[1] as string).toLowerCase();
  if (!SLUG.test(slug)) return null;
  return `https://www.linkedin.com/in/${slug}`;
}
