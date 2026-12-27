import { describe, expect, it } from 'vitest';
import { buildCsp, securityHeaders } from './security-headers';

const directives = (csp: string) =>
  Object.fromEntries(
    csp.split(';').map((part) => {
      const [name, ...values] = part.trim().split(/\s+/);
      return [name, values];
    }),
  );

describe('buildCsp', () => {
  const prod = directives(buildCsp({ nonce: 'abc123', isDev: false }));

  it('allows scripts only from this site and with the request nonce', () => {
    expect(prod['script-src']).toEqual(["'self'", "'nonce-abc123'", "'strict-dynamic'"]);
  });

  it('forbids framing, plugins and foreign form targets', () => {
    expect(prod['frame-ancestors']).toEqual(["'none'"]);
    expect(prod['object-src']).toEqual(["'none'"]);
    expect(prod['form-action']).toEqual(["'self'", 'https://api.razorpay.com']);
    expect(prod['base-uri']).toEqual(["'self'"]);
    expect(prod['default-src']).toEqual(["'self'"]);
  });

  it('never allows eval or inline script in production', () => {
    const text = buildCsp({ nonce: 'abc123', isDev: false });
    expect(text).not.toContain('unsafe-eval');
    expect(prod['script-src']).not.toContain("'unsafe-inline'");
    expect(prod['style-src']).toEqual(["'self'", "'nonce-abc123'"]);
    expect(text).toContain('upgrade-insecure-requests');
  });

  it('relaxes only what the development server needs', () => {
    const dev = directives(buildCsp({ nonce: 'abc123', isDev: true }));
    expect(dev['script-src']).toContain("'unsafe-eval'");
    expect(dev['style-src']).toEqual(["'self'", "'unsafe-inline'"]);
    expect(dev['frame-ancestors']).toEqual(["'none'"]);
    expect(Object.keys(dev)).not.toContain('upgrade-insecure-requests');
  });
});

describe('securityHeaders', () => {
  it('sets the fixed headers', () => {
    const headers = Object.fromEntries(securityHeaders({ isDev: false }));
    expect(headers['X-Content-Type-Options']).toBe('nosniff');
    expect(headers['Referrer-Policy']).toBe('strict-origin-when-cross-origin');
    expect(headers['X-Frame-Options']).toBe('DENY');
    expect(headers['Permissions-Policy']).toContain('camera=()');
    expect(headers['Strict-Transport-Security']).toContain('max-age=');
  });

  it('does not send HSTS from the development server', () => {
    const headers = Object.fromEntries(securityHeaders({ isDev: true }));
    expect(headers['Strict-Transport-Security']).toBeUndefined();
  });
});
