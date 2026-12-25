import { NextResponse, type NextRequest } from 'next/server';
import { buildCsp, securityHeaders } from '@/lib/security-headers';

/**
 * Runs before every page request: sets the security headers, with a fresh nonce
 * for the Content-Security-Policy. It does no auth; pages and actions check the
 * session themselves (see `@/lib/auth`).
 */
export function proxy(request: NextRequest): NextResponse {
  const isDev = process.env.NODE_ENV === 'development';
  const nonce = Buffer.from(crypto.randomUUID()).toString('base64');
  const csp = buildCsp({ nonce, isDev });

  // Next.js reads the nonce from the request's CSP header and applies it to its own scripts.
  const requestHeaders = new Headers(request.headers);
  requestHeaders.set('x-nonce', nonce);
  requestHeaders.set('Content-Security-Policy', csp);

  const response = NextResponse.next({ request: { headers: requestHeaders } });
  response.headers.set('Content-Security-Policy', csp);
  for (const [name, value] of securityHeaders({ isDev })) response.headers.set(name, value);
  return response;
}

export const config = {
  matcher: [
    {
      // Everything except static assets, which need no page policy.
      source: '/((?!_next/static|_next/image|favicon.ico).*)',
      missing: [
        { type: 'header', key: 'next-router-prefetch' },
        { type: 'header', key: 'purpose', value: 'prefetch' },
      ],
    },
  ],
};
