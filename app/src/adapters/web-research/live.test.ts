import { describe, expect, it } from 'vitest';
import { WebResearchError } from '@/ports/web-research';
import {
  LiveWebResearch,
  RESEARCH_MAX_BYTES,
  RESEARCH_TIMEOUT_MS,
  RESEARCH_USER_AGENT,
} from './live';
import type { HostResolver } from './net';
import type { Transport, TransportOptions, TransportResponse } from './transport';

const DOMAIN = 'lantern.example';
const PUBLIC = { address: '93.184.216.34', family: 4 } as const;

type Answer =
  | Partial<TransportResponse>
  | WebResearchError
  | ((options: TransportOptions) => Partial<TransportResponse>);

/** A scripted site: answers by URL, records every request. robots.txt is 404 unless set. */
function site(pages: Record<string, Answer>, resolver?: HostResolver) {
  const requests: { url: string; options: TransportOptions }[] = [];
  const lookups: string[] = [];
  const transport: Transport = async (url, options) => {
    requests.push({ url, options });
    const answer = pages[url] ?? { status: 404 };
    if (answer instanceof WebResearchError) throw answer;
    const response = typeof answer === 'function' ? answer(options) : answer;
    return {
      status: response.status ?? 200,
      headers: { 'content-type': 'text/html; charset=utf-8', ...response.headers },
      body: response.body ?? '',
    };
  };
  const research = new LiveWebResearch({
    transport,
    resolver: async (host) => {
      lookups.push(host);
      return resolver ? resolver(host) : [PUBLIC];
    },
  });
  const fetched = () => requests.map((request) => request.url);
  return { research, requests, lookups, fetched };
}

const html = (body: string): Answer => ({ body });
const redirect = (location: string, status = 302): Answer => ({ status, headers: { location } });

describe('LiveWebResearch: what it will read', () => {
  it('identifies itself without personal details', () => {
    expect(RESEARCH_USER_AGENT).toMatch(/^RolishResearch\/\d/);
    expect(RESEARCH_USER_AGENT).not.toMatch(/@|https?:|\/Users\//);
  });

  it.each([
    ['http', 'http://lantern.example/'],
    ['credentials', 'https://user:pw@lantern.example/'],
    ['another port', 'https://lantern.example:8443/'],
    ['another site', 'https://other.example/'],
    ['a look-alike', 'https://notlantern.example/'],
    ['an IP literal', 'https://93.184.216.34/'],
    ['an IPv6 literal', 'https://[::1]/'],
  ])('refuses %s without resolving or connecting', async (_name, url) => {
    const { research, requests, lookups } = site({});
    await expect(research.fetchPage({ url, allowedDomain: DOMAIN })).rejects.toMatchObject({
      name: 'WebResearchError',
      kind: 'not_allowed',
    });
    expect(requests).toEqual([]);
    expect(lookups).toEqual([]);
  });

  it.each([
    ['loopback', '127.0.0.1', 4],
    ['private', '10.0.0.7', 4],
    ['link-local metadata', '169.254.169.254', 4],
    ['CGNAT', '100.64.1.1', 4],
    ['unspecified', '0.0.0.0', 4],
    ['multicast', '224.0.0.1', 4],
    ['broadcast', '255.255.255.255', 4],
    ['IPv6 loopback', '::1', 6],
    ['IPv6 unique-local', 'fd00::1', 6],
    ['IPv6 link-local', 'fe80::1', 6],
    ['IPv4-mapped loopback', '::ffff:127.0.0.1', 6],
  ] as const)('refuses a host that resolves to %s', async (_name, address, family) => {
    const { research, requests } = site({}, async () => [{ address, family }]);
    await expect(
      research.fetchPage({ url: 'https://lantern.example/', allowedDomain: DOMAIN }),
    ).rejects.toMatchObject({ kind: 'not_allowed' });
    expect(requests).toEqual([]);
  });

  it('refuses when any one of several addresses is private', async () => {
    const { research, requests } = site({}, async () => [
      PUBLIC,
      { address: '10.0.0.1', family: 4 },
    ]);
    await expect(
      research.fetchPage({ url: 'https://lantern.example/', allowedDomain: DOMAIN }),
    ).rejects.toMatchObject({ kind: 'not_allowed' });
    expect(requests).toEqual([]);
  });

  it('connects to the address it checked, with bounded, identity-encoded requests', async () => {
    const { research, requests } = site({ 'https://lantern.example/': html('<p>Hello</p>') });
    await research.fetchPage({ url: 'https://lantern.example/#top', allowedDomain: DOMAIN });
    expect(requests.map((request) => request.url)).toEqual([
      'https://lantern.example/robots.txt',
      'https://lantern.example/',
    ]);
    for (const { options } of requests) {
      expect(options).toMatchObject({
        address: PUBLIC.address,
        family: 4,
        maxBytes: RESEARCH_MAX_BYTES,
        timeoutMs: RESEARCH_TIMEOUT_MS,
      });
      expect(options.headers).toMatchObject({
        'User-Agent': RESEARCH_USER_AGENT,
        'Accept-Encoding': 'identity',
      });
    }
    expect(RESEARCH_TIMEOUT_MS).toBe(10_000);
    expect(RESEARCH_MAX_BYTES).toBe(1024 * 1024);
  });

  it('reports a name that does not resolve as unreachable', async () => {
    const { research } = site({}, async () => {
      throw new Error('ENOTFOUND');
    });
    await expect(
      research.fetchPage({ url: 'https://lantern.example/', allowedDomain: DOMAIN }),
    ).rejects.toMatchObject({ kind: 'unreachable' });
  });

  it('gives up on a DNS lookup that never answers', async () => {
    const research = new LiveWebResearch({
      timeoutMs: 30,
      resolver: () => new Promise(() => {}),
      transport: async () => ({ status: 200, headers: {}, body: '' }),
    });
    await expect(
      research.fetchPage({ url: 'https://lantern.example/', allowedDomain: DOMAIN }),
    ).rejects.toMatchObject({ kind: 'timeout' });
  });
});

describe('LiveWebResearch: redirects', () => {
  it('follows same-site redirects and reports where the text came from', async () => {
    const { research, fetched } = site({
      'https://lantern.example/': redirect('https://www.lantern.example/'),
      'https://www.lantern.example/': redirect('/home', 301),
      'https://www.lantern.example/home': html('<title>Lantern</title><p>Hi</p>'),
    });
    const page = await research.fetchPage({
      url: 'https://lantern.example/',
      allowedDomain: DOMAIN,
    });
    expect(page.url).toBe('https://www.lantern.example/home');
    expect(page.title).toBe('Lantern');
    expect(fetched()).toEqual([
      'https://lantern.example/robots.txt',
      'https://lantern.example/',
      'https://www.lantern.example/robots.txt',
      'https://www.lantern.example/',
      'https://www.lantern.example/home',
    ]);
  });

  it.each([
    ['another site', 'https://elsewhere.example/'],
    ['http on the same site', 'http://lantern.example/plain'],
    ['an IP literal', 'https://169.254.169.254/latest/meta-data'],
    ['another port', 'https://lantern.example:8443/'],
  ])('refuses a redirect to %s', async (_name, location) => {
    const { research, fetched } = site({ 'https://lantern.example/': redirect(location) });
    await expect(
      research.fetchPage({ url: 'https://lantern.example/', allowedDomain: DOMAIN }),
    ).rejects.toMatchObject({ kind: 'not_allowed' });
    expect(fetched()).toEqual(['https://lantern.example/robots.txt', 'https://lantern.example/']);
  });

  it('checks the address of every redirect target', async () => {
    const { research, fetched } = site(
      { 'https://lantern.example/': redirect('https://intranet.lantern.example/') },
      async (host) => [host.startsWith('intranet.') ? { address: '10.0.0.9', family: 4 } : PUBLIC],
    );
    await expect(
      research.fetchPage({ url: 'https://lantern.example/', allowedDomain: DOMAIN }),
    ).rejects.toMatchObject({ kind: 'not_allowed' });
    expect(fetched()).toEqual(['https://lantern.example/robots.txt', 'https://lantern.example/']);
  });

  it('follows three redirects and refuses a fourth', async () => {
    const chain = {
      'https://lantern.example/0': redirect('/1'),
      'https://lantern.example/1': redirect('/2'),
      'https://lantern.example/2': redirect('/3'),
      'https://lantern.example/3': html('<p>End</p>'),
    };
    const ok = site(chain);
    const page = await ok.research.fetchPage({
      url: 'https://lantern.example/0',
      allowedDomain: DOMAIN,
    });
    expect(page.url).toBe('https://lantern.example/3');

    const tooMany = site({ ...chain, 'https://lantern.example/3': redirect('/4') });
    await expect(
      tooMany.research.fetchPage({ url: 'https://lantern.example/0', allowedDomain: DOMAIN }),
    ).rejects.toMatchObject({ kind: 'rejected' });
    expect(tooMany.fetched()).not.toContain('https://lantern.example/4');
  });
});

describe('LiveWebResearch: answers it will not use', () => {
  const kindFor = async (answer: Answer) => {
    const { research, fetched } = site({ 'https://lantern.example/x': answer });
    const error = await research
      .fetchPage({ url: 'https://lantern.example/x', allowedDomain: DOMAIN })
      .then(
        () => null,
        (caught: WebResearchError) => caught,
      );
    // Nothing is ever tried twice.
    expect(fetched().filter((url) => url.endsWith('/x'))).toHaveLength(1);
    return error?.kind;
  };

  it('maps statuses and failures to error kinds, without retrying', async () => {
    expect(await kindFor({ status: 404 })).toBe('not_found');
    expect(await kindFor({ status: 410 })).toBe('not_found');
    expect(await kindFor({ status: 403 })).toBe('rejected');
    expect(await kindFor({ status: 429 })).toBe('rejected');
    expect(await kindFor({ status: 500 })).toBe('rejected');
    expect(await kindFor({ status: 304 })).toBe('rejected');
    expect(await kindFor(new WebResearchError('unreachable', 'down'))).toBe('unreachable');
    expect(await kindFor(new WebResearchError('timeout', 'slow'))).toBe('timeout');
    expect(await kindFor(new WebResearchError('too_large', 'big'))).toBe('too_large');
  });

  it('reads only text/html and text/plain', async () => {
    expect(await kindFor({ headers: { 'content-type': 'application/pdf' } })).toBe('not_text');
    expect(await kindFor({ headers: { 'content-type': 'application/json' } })).toBe('not_text');
    expect(await kindFor({ headers: { 'content-type': undefined } })).toBe('not_text');
    expect(await kindFor({ headers: { 'content-type': 'TEXT/HTML; charset=UTF-8' } })).toBe(
      undefined,
    );
  });

  it('never puts page content in an error message', async () => {
    const { research } = site({
      'https://lantern.example/x': { status: 500, body: 'SECRET-BODY' },
    });
    const error = await research
      .fetchPage({ url: 'https://lantern.example/x', allowedDomain: DOMAIN })
      .catch((caught: Error) => caught);
    expect((error as Error).message).not.toContain('SECRET');
  });

  it('passes the caller signal on, and stops before connecting if already aborted', async () => {
    const controller = new AbortController();
    const { research, requests } = site({ 'https://lantern.example/': html('<p>Hi</p>') });
    await research.fetchPage({
      url: 'https://lantern.example/',
      allowedDomain: DOMAIN,
      signal: controller.signal,
    });
    expect(requests.every((request) => request.options.signal === controller.signal)).toBe(true);
    controller.abort();
    const again = site({});
    await expect(
      again.research.fetchPage({
        url: 'https://lantern.example/',
        allowedDomain: DOMAIN,
        signal: controller.signal,
      }),
    ).rejects.toMatchObject({ kind: 'timeout' });
    expect(again.requests).toEqual([]);
  });
});

describe('LiveWebResearch: robots.txt', () => {
  const robots = (body: string): Answer => ({ headers: { 'content-type': 'text/plain' }, body });

  it('does not fetch a disallowed page', async () => {
    const { research, fetched } = site({
      'https://lantern.example/robots.txt': robots('User-agent: *\nDisallow: /team\n'),
      'https://lantern.example/team': html('<p>Team</p>'),
      'https://lantern.example/about': html('<p>About</p>'),
    });
    await expect(
      research.fetchPage({ url: 'https://lantern.example/team', allowedDomain: DOMAIN }),
    ).rejects.toMatchObject({ kind: 'blocked_by_robots' });
    expect(fetched()).toEqual(['https://lantern.example/robots.txt']);
    const page = await research.fetchPage({
      url: 'https://lantern.example/about',
      allowedDomain: DOMAIN,
    });
    expect(page.text).toBe('About');
  });

  it('honours a group naming our own agent, and Allow by longest match', async () => {
    const { research } = site({
      'https://lantern.example/robots.txt': robots(
        'User-agent: RolishResearch\nDisallow: /company\nAllow: /company/about\n',
      ),
      'https://lantern.example/company/about': html('<p>About</p>'),
    });
    await expect(
      research.fetchPage({ url: 'https://lantern.example/company/team', allowedDomain: DOMAIN }),
    ).rejects.toMatchObject({ kind: 'blocked_by_robots' });
    await expect(
      research.fetchPage({ url: 'https://lantern.example/company/about', allowedDomain: DOMAIN }),
    ).resolves.toMatchObject({ text: 'About' });
  });

  it('checks the query string too', async () => {
    const { research } = site({
      'https://lantern.example/robots.txt': robots('User-agent: *\nDisallow: /*?preview=\n'),
    });
    await expect(
      research.fetchPage({ url: 'https://lantern.example/a?preview=1', allowedDomain: DOMAIN }),
    ).rejects.toMatchObject({ kind: 'blocked_by_robots' });
  });

  it('reads robots.txt once per host and reuses the answer', async () => {
    const { research, fetched } = site({
      'https://lantern.example/a': html('<p>A</p>'),
      'https://lantern.example/b': html('<p>B</p>'),
      'https://blog.lantern.example/': html('<p>Blog</p>'),
    });
    await Promise.all([
      research.fetchPage({ url: 'https://lantern.example/a', allowedDomain: DOMAIN }),
      research.fetchPage({ url: 'https://lantern.example/b', allowedDomain: DOMAIN }),
    ]);
    await research.fetchPage({ url: 'https://lantern.example/a', allowedDomain: DOMAIN });
    await research.fetchPage({ url: 'https://blog.lantern.example/', allowedDomain: DOMAIN });
    expect(fetched().filter((url) => url.endsWith('/robots.txt'))).toEqual([
      'https://lantern.example/robots.txt',
      'https://blog.lantern.example/robots.txt',
    ]);
  });

  it('treats a missing robots.txt as permission', async () => {
    const { research } = site({
      'https://lantern.example/robots.txt': { status: 404 },
      'https://lantern.example/': html('<p>Home</p>'),
    });
    await expect(
      research.fetchPage({ url: 'https://lantern.example/', allowedDomain: DOMAIN }),
    ).resolves.toMatchObject({ text: 'Home' });
  });

  it.each([
    ['a server error', { status: 503 }],
    ['a refusal', { status: 403 }],
    ['an oversized file', new WebResearchError('too_large', 'big')],
    ['a redirect off the site', redirect('https://elsewhere.example/robots.txt')],
  ] as [string, Answer][])('leaves the site alone when robots.txt gives %s', async (_n, answer) => {
    const { research, fetched } = site({
      'https://lantern.example/robots.txt': answer,
      'https://lantern.example/': html('<p>Home</p>'),
    });
    await expect(
      research.fetchPage({ url: 'https://lantern.example/', allowedDomain: DOMAIN }),
    ).rejects.toMatchObject({ kind: 'blocked_by_robots' });
    expect(fetched()).toEqual(['https://lantern.example/robots.txt']);
  });

  it.each(['unreachable', 'timeout'] as const)(
    'reports a site whose robots.txt read ends in "%s" as that, reads no page, and does not hammer it',
    async (kind) => {
      const { research, fetched } = site({
        'https://lantern.example/robots.txt': new WebResearchError(kind, 'x'),
        'https://lantern.example/': html('<p>Home</p>'),
        'https://lantern.example/about': html('<p>About</p>'),
      });
      for (const path of ['/', '/about']) {
        await expect(
          research.fetchPage({ url: `https://lantern.example${path}`, allowedDomain: DOMAIN }),
        ).rejects.toMatchObject({ kind });
      }
      expect(fetched()).toEqual(['https://lantern.example/robots.txt']);
    },
  );

  it('follows a same-site redirect of robots.txt', async () => {
    const { research } = site({
      'https://lantern.example/robots.txt': redirect('https://www.lantern.example/robots.txt'),
      'https://www.lantern.example/robots.txt': robots('User-agent: *\nDisallow: /\n'),
    });
    await expect(
      research.fetchPage({ url: 'https://lantern.example/', allowedDomain: DOMAIN }),
    ).rejects.toMatchObject({ kind: 'blocked_by_robots' });
  });

  it('reads robots.txt again once the cached answer is old', async () => {
    let clock = 0;
    const urls: string[] = [];
    const research = new LiveWebResearch({
      now: () => clock,
      resolver: async () => [PUBLIC],
      transport: async (url) => {
        urls.push(url);
        return url.endsWith('/robots.txt')
          ? { status: 404, headers: {}, body: '' }
          : { status: 200, headers: { 'content-type': 'text/html' }, body: '<p>Hi</p>' };
      },
    });
    const read = () =>
      research.fetchPage({ url: 'https://lantern.example/', allowedDomain: DOMAIN });
    await read();
    clock += 60 * 60 * 1000;
    await read();
    expect(urls.filter((url) => url.endsWith('/robots.txt'))).toHaveLength(1);
    clock += 24 * 60 * 60 * 1000;
    await read();
    expect(urls.filter((url) => url.endsWith('/robots.txt'))).toHaveLength(2);
  });

  it('does not remember a robots.txt read the caller abandoned', async () => {
    const controller = new AbortController();
    let robotsReads = 0;
    const research = new LiveWebResearch({
      resolver: async () => [PUBLIC],
      transport: async (url) => {
        if (!url.endsWith('/robots.txt')) {
          return { status: 200, headers: { 'content-type': 'text/html' }, body: '<p>Hi</p>' };
        }
        robotsReads += 1;
        if (robotsReads === 1) {
          controller.abort();
          throw new WebResearchError('timeout', 'stopped');
        }
        return { status: 404, headers: {}, body: '' };
      },
    });
    await expect(
      research.fetchPage({
        url: 'https://lantern.example/',
        allowedDomain: DOMAIN,
        signal: controller.signal,
      }),
    ).rejects.toMatchObject({ kind: 'timeout' });
    await expect(
      research.fetchPage({ url: 'https://lantern.example/', allowedDomain: DOMAIN }),
    ).resolves.toMatchObject({ text: 'Hi' });
  });
});

describe('LiveWebResearch: what a page becomes', () => {
  const read = async (body: string, headers: Record<string, string> = {}) => {
    const { research } = site({ 'https://www.lantern.example/company/about': { body, headers } });
    return research.fetchPage({
      url: 'https://www.lantern.example/company/about',
      allowedDomain: DOMAIN,
    });
  };

  it('returns plain text and a plain title: no markup survives', async () => {
    const page = await read(
      `<html><head><title> Lantern &amp; Co <b>Labs</b>\n (fictional) </title>
       <style>p{color:red}</style></head>
       <body><script>alert("x")</script><h1>About us</h1>
       <p onclick="steal()">We build <em>lamps</em>.</p><ul><li>One</li><li>Two</li></ul></body></html>`,
    );
    expect(page.title).toBe('Lantern & Co Labs (fictional)');
    expect(page.text).toBe('About us\n\nWe build lamps.\n\n• One\n• Two');
    expect(page.text).not.toMatch(/[<>]|alert|steal|color/);
  });

  it('bounds the title and the text', async () => {
    const page = await read(`<title>${'T'.repeat(900)}</title><p>${'word '.repeat(10_000)}</p>`);
    expect(page.title).toHaveLength(300);
    expect(page.text.length).toBeLessThanOrEqual(20_000);
    expect(page.text.length).toBeGreaterThan(19_000);
    expect((await read('<p>No title</p>')).title).toBeNull();
    expect((await read('<title>  </title><p>Blank title</p>')).title).toBeNull();
  });

  it('lists same-site https links: absolute, no fragments, no repeats', async () => {
    const page = await read(`
      <a href="/careers">Careers</a>
      <a class="x" href='team#people'>Team</a>
      <a href=/blog>Blog</a>
      <a href="https://blog.lantern.example/post?a=1&amp;b=2#c">Post</a>
      <a href="/careers#open">Careers again</a>
      <a href="#top">Top</a>
      <a href="https://other.example/">Elsewhere</a>
      <a href="http://lantern.example/plain">Plain http</a>
      <a href="https://lantern.example:8443/">Port</a>
      <a href="https://user@lantern.example/x">Credentials</a>
      <a href="javascript:alert(1)">Script</a>
      <a href="tel:+910000000000">Phone</a>
      <a href="https://[bad">Broken</a>
      <script>var a = '<a href="/from-script">x</a>';</script>
      <!-- <a href="/from-comment">x</a> -->`);
    expect(page.links).toEqual([
      'https://www.lantern.example/careers',
      'https://www.lantern.example/company/team',
      'https://www.lantern.example/blog',
      'https://blog.lantern.example/post?a=1&b=2',
      'https://www.lantern.example/company/about',
    ]);
  });

  it('keeps at most 200 links', async () => {
    const many = Array.from({ length: 400 }, (_, index) => `<a href="/p/${index}">p</a>`).join('');
    expect((await read(many)).links).toHaveLength(200);
  });

  it('collects lower-cased addresses from mailto links and from the text', async () => {
    const page = await read(`
      <a href="mailto:Careers@Lantern.example?subject=Hello">Write to us</a>
      <a href="mailto:first@lantern.example,%20second@lantern.example">Two</a>
      <p>Or press@lantern.example. Again: CAREERS@lantern.example</p>
      <img src="/logo@2x.png" alt="logo@2x.png">
      <p>Not addresses: someone@ and @lantern and logo@2x.png</p>`);
    expect(page.emails).toEqual([
      'careers@lantern.example',
      'first@lantern.example',
      'second@lantern.example',
      'press@lantern.example',
    ]);
  });

  it('keeps at most 20 addresses', async () => {
    const many = Array.from({ length: 40 }, (_, index) => `p${index}@lantern.example`).join(' ');
    expect((await read(`<p>${many}</p>`)).emails).toHaveLength(20);
  });

  it('reads text/plain as text, line for line, with no links', async () => {
    const page = await read('Line one <b>not bold</b>\nLine two & more\nhello@lantern.example', {
      'content-type': 'text/plain',
    });
    expect(page.title).toBeNull();
    expect(page.text).toBe('Line one <b>not bold</b>\nLine two & more\nhello@lantern.example');
    expect(page.links).toEqual([]);
    expect(page.emails).toEqual(['hello@lantern.example']);
  });
});
