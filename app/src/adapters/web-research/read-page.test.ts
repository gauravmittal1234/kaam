import { describe, expect, it } from 'vitest';
import { readPage } from './live';

const OPTIONS = {
  url: new URL('https://tidewater.example/about'),
  allowedDomain: 'tidewater.example',
  isHtml: true,
};

describe('readPage', () => {
  it('reads the title, text, same-site links and addresses of an ordinary page', () => {
    const page = readPage(
      `<html><head><title>About &amp; team</title><script>var a = '<a href="/hidden">x</a>';</script></head>
       <body><p>We build boats.</p><!-- <a href="/old">old</a> -->
       <a class="x" href="/jobs">Jobs</a> <A HREF='https://tidewater.example/team#top'>Team</A>
       <a href=/press>Press</a> <a href="https://elsewhere.example/">Away</a>
       <a href="mailto:careers@tidewater.example?subject=Hi">Write</a></body></html>`,
      OPTIONS,
    );
    expect(page.title).toBe('About & team');
    expect(page.text).toContain('We build boats.');
    expect(page.links).toEqual([
      'https://tidewater.example/jobs',
      'https://tidewater.example/team',
      'https://tidewater.example/press',
    ]);
    expect(page.emails).toEqual(['careers@tidewater.example']);
  });

  // A megabyte is the most the adapter will hand over. Each of these took minutes.
  it.each([
    ['unclosed scripts', '<script '],
    ['unclosed comments', '<!-- '],
    ['titles that never close', '<title>x'],
    ['anchors without an address', '<a '],
    ['anchors that never close', '<a x="1" '],
    ['half-written addresses', '<a href= '],
  ])('reads a megabyte of %s in well under a second or two', (_name, piece) => {
    const body = piece.repeat(Math.ceil(1_000_000 / piece.length));
    const started = performance.now();
    const page = readPage(body, OPTIONS);
    expect(performance.now() - started).toBeLessThan(3000);
    expect(page.links.length).toBeLessThanOrEqual(200);
  });
});
