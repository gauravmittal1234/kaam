import { describe, expect, it } from 'vitest';
import { pickPages } from './links';

const pick = (links: string[], limit = 3, exclude: string[] = ['https://lantern.example/']) =>
  pickPages(links, { allowedDomain: 'lantern.example', exclude, limit });

describe('pickPages', () => {
  it('picks one page each of about, careers and blog, in that order', () => {
    expect(
      pick([
        'https://lantern.example/blog',
        'https://lantern.example/pricing',
        'https://lantern.example/careers',
        'https://lantern.example/about',
        'https://lantern.example/contact',
      ]),
    ).toEqual([
      { url: 'https://lantern.example/about', kind: 'about' },
      { url: 'https://lantern.example/careers', kind: 'careers' },
      { url: 'https://lantern.example/blog', kind: 'blog' },
    ]);
  });

  it('recognises the usual words for each kind', () => {
    const kindOf = (path: string) => pick([`https://lantern.example${path}`])[0]?.kind;
    for (const path of ['/about-us', '/company', '/team', '/About', '/who-we-are', '/about.html']) {
      expect(kindOf(path), path).toBe('about');
    }
    for (const path of ['/jobs', '/join', '/join-us', '/company/careers', '/career/']) {
      expect(kindOf(path), path).toBe('careers');
    }
    for (const path of ['/news', '/engineering', '/blog/']) {
      expect(kindOf(path), path).toBe('blog');
    }
    for (const path of ['/pricing', '/aboutface', '/blogroll', '/products/team-chat', '/']) {
      expect(kindOf(path), path).toBeUndefined();
    }
  });

  it('takes the section page, not an article inside it', () => {
    expect(
      pick([
        'https://lantern.example/blog/2026/why-we-wrote-about-our-company',
        'https://lantern.example/blog/a-post-about-careers',
        'https://lantern.example/a/b/c/about',
      ]),
    ).toEqual([]);
  });

  it('prefers the shortest path within a kind', () => {
    expect(
      pick([
        'https://lantern.example/company/about-us',
        'https://lantern.example/company',
        'https://lantern.example/about',
        'https://lantern.example/en/team',
      ]),
    ).toEqual([{ url: 'https://lantern.example/about', kind: 'about' }]);
  });

  it('stays inside the limit, keeping the higher-priority kinds', () => {
    const links = [
      'https://lantern.example/blog',
      'https://lantern.example/careers',
      'https://lantern.example/about',
    ];
    expect(pick(links, 2).map((page) => page.kind)).toEqual(['about', 'careers']);
    expect(pick(links, 1).map((page) => page.kind)).toEqual(['about']);
    expect(pick(links, 0)).toEqual([]);
  });

  it('never leaves the company site, and ignores unusable addresses', () => {
    expect(
      pick([
        'https://other.example/about',
        'https://lantern.example.evil.example/about',
        'https://notlantern.example/about',
        'http://lantern.example/about',
        'https://lantern.example:8443/about',
        'https://user@lantern.example/about',
        'https://lantern.example/about?ref=nav',
        'mailto:about@lantern.example',
        'not a url',
        `https://lantern.example/${'a'.repeat(600)}/about`,
      ]),
    ).toEqual([]);
  });

  it('accepts subdomains, and reads a section from a subdomain name', () => {
    expect(
      pick([
        'https://www.lantern.example/about#team',
        'https://careers.lantern.example/',
        'https://blog.lantern.example/',
        'https://app.lantern.example/',
      ]),
    ).toEqual([
      { url: 'https://www.lantern.example/about', kind: 'about' },
      { url: 'https://careers.lantern.example/', kind: 'careers' },
      { url: 'https://blog.lantern.example/', kind: 'blog' },
    ]);
  });

  it('never picks the home page again', () => {
    expect(
      pick(
        [
          'https://lantern.example/',
          'https://www.lantern.example/',
          'https://lantern.example/#about',
          'https://www.lantern.example/company',
        ],
        3,
        ['https://lantern.example/', 'https://www.lantern.example/company'],
      ),
    ).toEqual([]);
  });
});
