import { describe, expect, it } from 'vitest';
import { LiveWebResearch, RESEARCH_MAX_IMAGE_BYTES } from './live';
import type { TransportOptions, TransportResponse } from './transport';

const DOMAIN = 'lantern.example';
const HOME = `https://${DOMAIN}/`;
const PUBLIC = { address: '93.184.216.34', family: 4 } as const;

function site(pages: Record<string, Partial<TransportResponse>>, address: string = PUBLIC.address) {
  const requests: { url: string; options: TransportOptions }[] = [];
  const research = new LiveWebResearch({
    resolver: async () => [{ address, family: 4 }],
    transport: async (url, options) => {
      requests.push({ url, options });
      const answer = pages[url] ?? { status: 404 };
      return { status: 200, headers: {}, body: '', ...answer };
    },
  });
  const read = (url: string) => research.fetchImage({ url, allowedDomain: DOMAIN });
  return { research, requests, read };
}
const page = (body: string) => ({ headers: { 'content-type': 'text/html' }, body });
const picture = (type = 'image/png') => ({
  headers: { 'content-type': type },
  bytes: new Uint8Array([1, 2, 3]),
});

describe('the icons a page names', () => {
  it('are read from its link tags, whole and on its own site only', async () => {
    const { research } = site({
      [HOME]: page(`<head>
        <link rel="apple-touch-icon" sizes="180x180" href="/apple.png?a=1&amp;b=2">
        <LINK href='https://static.lantern.example/i.webp' type="image/webp" rel='shortcut icon'>
        <link rel=icon href=plain.png>
        <link rel="stylesheet" href="/site.css">
        <link rel="icon" href="https://cdn.other.example/i.png">
        <link rel="icon" href="http://lantern.example/i.png">
        <link rel="icon" href="https://10.0.0.1/i.png">
        <link rel="icon" href="data:image/png;base64,AAAA">
        <link rel="icon">`),
    });
    expect(await research.fetchIcons({ url: HOME, allowedDomain: DOMAIN })).toEqual({
      url: HOME,
      icons: [
        { url: `${HOME}apple.png?a=1&b=2`, isApple: true, type: null, sizes: '180x180' },
        {
          url: 'https://static.lantern.example/i.webp',
          isApple: false,
          type: 'image/webp',
          sizes: null,
        },
        { url: `${HOME}plain.png`, isApple: false, type: null, sizes: null },
      ],
    });
  });

  it('are found quickly however the page is built', async () => {
    const { research } = site({ [HOME]: page('<link '.repeat(170_000) + '>') });
    const started = Date.now();
    await research.fetchIcons({ url: HOME, allowedDomain: DOMAIN });
    expect(Date.now() - started).toBeLessThan(1500);
  });
});

describe('reading a picture', () => {
  it('gives its bytes, asked for with a smaller limit than a page', async () => {
    const { read, requests } = site({ [`${HOME}i.png`]: picture() });
    expect((await read(`${HOME}i.png`)).bytes).toEqual(new Uint8Array([1, 2, 3]));
    expect(requests.at(-1)?.options).toMatchObject({
      binary: true,
      maxBytes: RESEARCH_MAX_IMAGE_BYTES,
      address: PUBLIC.address,
    });
  });

  it.each(['image/svg+xml', 'text/html', 'application/octet-stream', ''])(
    'refuses %s',
    async (type) => {
      const { read } = site({ [`${HOME}i.png`]: picture(type) });
      await expect(read(`${HOME}i.png`)).rejects.toMatchObject({ kind: 'not_image' });
    },
  );

  it.each(['127.0.0.1', '10.0.0.7', '169.254.169.254'])(
    'never connects to a private address (%s)',
    async (address) => {
      const { read, requests } = site({ [`${HOME}i.png`]: picture() }, address);
      await expect(read(`${HOME}i.png`)).rejects.toMatchObject({ kind: 'not_allowed' });
      expect(requests).toEqual([]);
    },
  );

  it.each([
    'https://other.example/i.png',
    'https://169.254.169.254/i.png',
    'http://lantern.example/',
  ])('does not follow a redirect to %s', async (location) => {
    const { read, requests } = site({
      [`${HOME}i.png`]: { status: 302, headers: { location } },
    });
    await expect(read(`${HOME}i.png`)).rejects.toMatchObject({ kind: 'not_allowed' });
    expect(requests.map(({ url }) => url)).not.toContain(location);
  });

  it('obeys robots.txt', async () => {
    const { read } = site({
      [`${HOME}robots.txt`]: {
        headers: { 'content-type': 'text/plain' },
        body: 'User-agent: *\nDisallow: /i.png',
      },
      [`${HOME}i.png`]: picture(),
    });
    await expect(read(`${HOME}i.png`)).rejects.toMatchObject({ kind: 'blocked_by_robots' });
  });
});
