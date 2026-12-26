import { checkUrl } from '@/adapters/web-research/net';
import {
  WebResearchError,
  type WebPage,
  type WebPageRequest,
  type WebResearchErrorKind,
  type WebResearchPort,
} from '@/ports/web-research';

/** A page a test (or a fixtures file) puts on the fake web. Only fictional companies. */
export interface FakeWebPage {
  title?: string | null;
  text: string;
  links?: string[];
  emails?: string[];
  /** The address the page "redirects" to. Defaults to the address asked for. */
  url?: string;
}

export interface FakeWebResearchOptions {
  /** Pages keyed by address. */
  pages?: Record<string, FakeWebPage>;
}

/**
 * Serves only the pages a test put in; every other address is "not found". It still
 * refuses anything that is not https on the company's own site, so a caller that would
 * be refused by the real reader is refused here too.
 */
export class FakeWebResearch implements WebResearchPort {
  readonly calls: { url: string; allowedDomain: string }[] = [];
  private readonly pages = new Map<string, FakeWebPage | WebResearchErrorKind>();

  constructor(options: FakeWebResearchOptions = {}) {
    for (const [url, page] of Object.entries(options.pages ?? {})) this.set(url, page);
  }

  private key(url: string): string {
    const parsed = new URL(url);
    parsed.hash = '';
    return parsed.href;
  }

  set(url: string, page: FakeWebPage): void {
    this.pages.set(this.key(url), page);
  }

  fail(url: string, kind: WebResearchErrorKind): void {
    this.pages.set(this.key(url), kind);
  }

  async fetchPage(request: WebPageRequest): Promise<WebPage> {
    this.calls.push({ url: request.url, allowedDomain: request.allowedDomain });
    const url = checkUrl(request.url, request.allowedDomain);
    url.hash = '';
    const page = this.pages.get(url.href);
    if (page === undefined) throw new WebResearchError('not_found', 'The page was not found.');
    if (typeof page === 'string') throw new WebResearchError(page, `Fake web: ${page}.`);
    return {
      url: page.url ?? url.href,
      title: page.title ?? null,
      text: page.text,
      links: [...(page.links ?? [])],
      emails: (page.emails ?? []).map((email) => email.toLowerCase()),
    };
  }
}
