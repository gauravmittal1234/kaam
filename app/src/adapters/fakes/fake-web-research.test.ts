import { describe, expect, it } from 'vitest';
import { FakeWebResearch } from './fake-web-research';

const DOMAIN = 'lantern.example';

describe('FakeWebResearch', () => {
  it('serves the pages it was given, and records each call', async () => {
    const web = new FakeWebResearch({
      pages: { 'https://lantern.example/': { title: 'Lantern', text: 'Home' } },
    });
    web.set('https://lantern.example/about', {
      text: 'About',
      links: ['https://lantern.example/team'],
      emails: ['Jobs@Lantern.example'],
    });
    expect(await web.fetchPage({ url: 'https://lantern.example', allowedDomain: DOMAIN })).toEqual({
      url: 'https://lantern.example/',
      title: 'Lantern',
      text: 'Home',
      links: [],
      emails: [],
    });
    expect(
      await web.fetchPage({ url: 'https://lantern.example/about#team', allowedDomain: DOMAIN }),
    ).toEqual({
      url: 'https://lantern.example/about',
      title: null,
      text: 'About',
      links: ['https://lantern.example/team'],
      emails: ['jobs@lantern.example'],
    });
    expect(web.calls).toEqual([
      { url: 'https://lantern.example', allowedDomain: DOMAIN },
      { url: 'https://lantern.example/about#team', allowedDomain: DOMAIN },
    ]);
  });

  it('can stand in for a redirect', async () => {
    const web = new FakeWebResearch();
    web.set('https://lantern.example/', { text: 'Home', url: 'https://www.lantern.example/' });
    const page = await web.fetchPage({ url: 'https://lantern.example/', allowedDomain: DOMAIN });
    expect(page.url).toBe('https://www.lantern.example/');
  });

  it('answers "not found" for anything it was not given', async () => {
    await expect(
      new FakeWebResearch().fetchPage({ url: 'https://lantern.example/x', allowedDomain: DOMAIN }),
    ).rejects.toMatchObject({ name: 'WebResearchError', kind: 'not_found' });
  });

  it('fails a page on request', async () => {
    const web = new FakeWebResearch();
    web.fail('https://lantern.example/', 'unreachable');
    await expect(
      web.fetchPage({ url: 'https://lantern.example/', allowedDomain: DOMAIN }),
    ).rejects.toMatchObject({ kind: 'unreachable' });
  });

  it('refuses what the real reader would refuse, even for a page it holds', async () => {
    const web = new FakeWebResearch({ pages: { 'https://other.example/': { text: 'Other' } } });
    for (const url of [
      'https://other.example/',
      'http://lantern.example/',
      'https://lantern.example:8443/',
      'https://user@lantern.example/',
    ]) {
      await expect(web.fetchPage({ url, allowedDomain: DOMAIN })).rejects.toMatchObject({
        kind: 'not_allowed',
      });
    }
    expect(web.calls).toHaveLength(4);
  });
});
