import { NextRequest } from 'next/server';
import { describe, expect, it } from 'vitest';
import { proxy } from './proxy';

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
