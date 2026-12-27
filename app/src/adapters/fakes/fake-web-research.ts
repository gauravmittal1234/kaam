import { checkUrl } from '@/adapters/web-research/net';
import {
  WebResearchError,
  type SiteIcon,
  type SiteIcons,
  type SiteImage,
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
  /** The icons its head names. */
  icons?: SiteIcon[];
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
  private readonly images = new Map<string, Uint8Array>();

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

  setImage(url: string, bytes: Uint8Array): void {
    this.images.set(this.key(url), bytes);
  }

  fail(url: string, kind: WebResearchErrorKind): void {
    this.pages.set(this.key(url), kind);
  }

  private open(request: WebPageRequest): URL {
    this.calls.push({ url: request.url, allowedDomain: request.allowedDomain });
    const url = checkUrl(request.url, request.allowedDomain);
    url.hash = '';
    const page = this.pages.get(url.href);
    if (typeof page === 'string') throw new WebResearchError(page, `Fake web: ${page}.`);
    return url;
  }

  private page(url: URL): FakeWebPage {
    const page = this.pages.get(url.href);
    if (typeof page !== 'object') {
      throw new WebResearchError('not_found', 'The page was not found.');
    }
    return page;
  }

  async fetchIcons(request: WebPageRequest): Promise<SiteIcons> {
    const url = this.open(request);
    const page = this.page(url);
    return { url: page.url ?? url.href, icons: [...(page.icons ?? [])] };
  }

  async fetchImage(request: WebPageRequest): Promise<SiteImage> {
    const bytes = this.images.get(this.open(request).href);
    if (!bytes) throw new WebResearchError('not_found', 'The page was not found.');
    return { bytes };
  }

  async fetchPage(request: WebPageRequest): Promise<WebPage> {
    const url = this.open(request);
    const page = this.page(url);
    return {
      url: page.url ?? url.href,
      title: page.title ?? null,
      text: page.text,
      links: [...(page.links ?? [])],
      emails: (page.emails ?? []).map((email) => email.toLowerCase()),
    };
  }
}
