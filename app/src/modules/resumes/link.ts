/** A web address as people type it ("linkedin.com/in/asha"), or null when it is not one. */
export function safeLink(value: string): string | null {
  const typed = value.trim();
  if (!typed || typed.length > 200 || /\s/.test(typed)) return null;
  const text = /^[a-z][a-z0-9+.-]*:/i.test(typed) ? typed : `https://${typed}`;
  let url: URL;
  try {
    url = new URL(text);
  } catch {
    return null;
  }
  if (url.protocol !== 'https:' && url.protocol !== 'http:') return null;
  if (url.username || url.password || !/\.[a-z]{2,}$/i.test(url.hostname)) return null;
  return url.toString();
}

export type VideoSite = 'YouTube' | 'Vimeo';
const VIDEO_SITES: Record<string, VideoSite> = {
  'youtube.com': 'YouTube',
  'm.youtube.com': 'YouTube',
  'youtu.be': 'YouTube',
  'vimeo.com': 'Vimeo',
  'player.vimeo.com': 'Vimeo',
};
/** One video on YouTube or Vimeo. Null for any other address, and for the front page of either. */
export function videoLink(value: string): { href: string; site: VideoSite } | null {
  const href = safeLink(value);
  if (!href) return null;
  const url = new URL(href);
  const site = VIDEO_SITES[url.hostname.replace(/^www\./, '')];
  if (!site || url.port || (url.pathname === '/' && !url.searchParams.has('v'))) return null;
  url.protocol = 'https:';
  return { href: url.toString(), site };
}
