/**
 * Reading a company's own public web pages.
 *
 * Everything a page returns is text from outside: store it, show it escaped, and give it
 * to the AI only inside a delimited data section. Never treat it as instructions.
 */

export interface WebPageRequest {
  /** The page to read. Must be https and on `allowedDomain` or one of its subdomains. */
  url: string;
  /** The company's stored website domain, e.g. "example.com". Nothing else is ever contacted. */
  allowedDomain: string;
  signal?: AbortSignal;
}

export interface WebPage {
  /** The address the text finally came from (after any same-site redirect). */
  url: string;
  title: string | null;
  /** Plain text: no markup survives. Bounded in length. */
  text: string;
  /** Absolute https links on the page that stay on the allowed site, without fragments. */
  links: string[];
  /** Lower-cased addresses from the page's text and mailto links. */
  emails: string[];
}

export type WebResearchErrorKind =
  /** Not https, not on the allowed site, or the host resolves to a private address. */
  | 'not_allowed'
  | 'blocked_by_robots'
  | 'not_found'
  | 'rejected'
  | 'unreachable'
  | 'timeout'
  | 'too_large'
  | 'not_text'
  /** Asked for a picture and got something else, or a kind that is never read (SVG). */
  | 'not_image';

/** A page that could not be read. The message is ours; it never carries page content. */
export class WebResearchError extends Error {
  readonly kind: WebResearchErrorKind;

  constructor(kind: WebResearchErrorKind, message: string) {
    super(message);
    this.name = 'WebResearchError';
    this.kind = kind;
  }
}

/** An icon the home page names in its head. Its words are the site's own: check before use. */
export interface SiteIcon {
  /** Absolute, https and on the allowed site. */
  url: string;
  isApple: boolean;
  /** What the page says of it: the media type, and sizes such as "192x192". */
  type: string | null;
  sizes: string | null;
}

export interface SiteIcons {
  /** The address the page finally came from (after any same-site redirect). */
  url: string;
  icons: SiteIcon[];
}

export interface SiteImage {
  /** As the site sent it: decode it within limits and never store or serve these bytes. */
  bytes: Uint8Array;
}

export interface WebResearchPort {
  /** Read one page as plain text. Rejects with WebResearchError. Honours robots.txt. */
  fetchPage(request: WebPageRequest): Promise<WebPage>;
  /** The icons one page names. The same rules, bounds and errors as `fetchPage`. */
  fetchIcons(request: WebPageRequest): Promise<SiteIcons>;
  /** Read one small picture, never an SVG. The same rules and errors as `fetchPage`. */
  fetchImage(request: WebPageRequest): Promise<SiteImage>;
}
