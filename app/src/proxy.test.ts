import { unstable_doesMiddlewareMatch as reachesProxy } from 'next/experimental/testing/server';
import { NextRequest } from 'next/server';
import { describe, expect, it } from 'vitest';
import { config, proxy } from './proxy';

const headersOf = (path: string) => proxy(new NextRequest(`http://localhost:3100${path}`)).headers;

describe('the page that connects an app', () => {
  it('keeps its address to itself, is never stored, and lets the app’s window hear back', () => {
    const headers = headersOf('/oauth/authorize?client_id=a');
    // Not no-referrer: that also hides the Origin a form post is checked by.
    expect(headers.get('referrer-policy')).toBe('same-origin');
    expect(headers.get('cache-control')).toContain('no-store');
    expect(headers.get('cross-origin-opener-policy')).toBe('unsafe-none');
    expect(headers.get('x-frame-options')).toBe('DENY');
    expect(headers.get('content-security-policy')).toContain("frame-ancestors 'none'");
  });

  it('is the only one with those exceptions', () => {
    for (const path of ['/home', '/connect-ai', '/oauth/authorize/x', '/oauth/token']) {
      expect(headersOf(path).get('cross-origin-opener-policy'), path).toBe('same-origin');
    }
  });
});

describe('a resume on the web', () => {
  it('is never stored, passes no address on, and speaks for itself to search engines', () => {
    for (const path of ['/r/asha-sample', '/r/asha-sample/resume.pdf']) {
      const headers = headersOf(path);
      expect(headers.get('cache-control'), path).toBe('private, no-store');
      expect(headers.get('referrer-policy'), path).toBe('no-referrer');
      // One set here would win over the page's own.
      expect(headers.has('x-robots-tag'), path).toBe(false);
      expect(headers.get('content-security-policy'), path).toContain("frame-ancestors 'none'");
    }
  });
});

describe('requests a browser makes ahead of time', () => {
  const AHEAD = [
    { 'next-router-prefetch': '1' },
    { purpose: 'prefetch' },
    { 'sec-purpose': 'prefetch;prerender' },
  ];

  it('go through the same policy as any other', () => {
    for (const headers of [{}, ...AHEAD]) {
      for (const path of ['/', '/home', '/staff', '/p/abc', '/waitlist/confirm/abc', '/sign-in']) {
        const url = `http://localhost:3100${path}`;
        expect(reachesProxy({ config, url, headers }), `${path} ${JSON.stringify(headers)}`).toBe(
          true,
        );
      }
    }
  });

  it('for a pitch or waitlist link are never stored, and never pass the address on', () => {
    for (const path of ['/p/abc', '/waitlist/confirm/abc', '/waitlist/leave/abc', '/not-me/abc']) {
      const answer = headersOf(path);
      expect(answer.get('cache-control'), path).toBe('private, no-store');
      expect(answer.get('referrer-policy'), path).toBe('no-referrer');
      expect(answer.get('x-frame-options'), path).toBe('DENY');
    }
  });

  it('leave out only the files of the build', () => {
    for (const path of ['/_next/static/chunks/a.js', '/favicon.ico']) {
      expect(reachesProxy({ config, url: `http://localhost:3100${path}` }), path).toBe(false);
    }
  });
});

describe('the address a page is told', () => {
  it('is the one that was asked for, whatever the browser says it is', () => {
    const request = new NextRequest('http://localhost:3100/matches/42?a=b', {
      headers: { 'x-rolish-path': '/matches/7' },
    });
    expect(proxy(request).headers.get('x-middleware-request-x-rolish-path')).toBe('/matches/42');
  });
});
