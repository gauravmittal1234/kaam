import { NextResponse, type NextRequest } from 'next/server';
import { STAFF_COOKIE } from '@/lib/auth/staff-cookie';
import { PATH_HEADER } from '@/lib/auth/shared-job';
import { buildCsp, DOCUMENT_CSP, securityHeaders } from '@/lib/security-headers';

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
  // Pages and layouts are not told their address: sign-in has to know which job was opened.
  requestHeaders.set(PATH_HEADER, request.nextUrl.pathname);

  // Without a staff cookie the staff desk is answered by the ordinary not-found page, so its
  // code never runs and the answer does not give it away. With one, the pages decide.
  const response = isStaffPathWithoutCookie(request)
    ? NextResponse.rewrite(new URL('/not-found', request.url), {
        request: { headers: requestHeaders },
      })
    : NextResponse.next({ request: { headers: requestHeaders } });
  response.headers.set('Content-Security-Policy', csp);
  for (const [name, value] of securityHeaders({ isDev })) response.headers.set(name, value);
  // A public pitch page: never listed by a search engine, and its address (the only
  // secret it has) is never passed on to another site.
  // So is a page made for one job, under /for/, and a friend's invite, under /i/.
  // The same holds for a waitlist link, whose address is what lets someone confirm or leave,
  // for the link that stops the morning email, and for the one that takes an account back.
  if (/^\/(p|for|i|waitlist|stop-picks|stop-job-emails|not-me)\//.test(request.nextUrl.pathname)) {
    response.headers.set('X-Robots-Tag', 'noindex, nofollow, noarchive');
    response.headers.set('Referrer-Policy', 'no-referrer');
    response.headers.set('Cache-Control', 'private, no-store');
  }
  // A resume on the web: never kept, so that taking it down works at once. Whether search engines
  // may list it is its owner's choice, so the page says that itself.
  if (/^\/r\//.test(request.nextUrl.pathname)) {
    response.headers.set('Referrer-Policy', 'no-referrer');
    response.headers.set('Cache-Control', 'private, no-store');
  }
  // Pages about open jobs: plain documents on the website's address, with its own files only.
  if (/^\/open-jobs(\/|$)/.test(request.nextUrl.pathname)) {
    response.headers.set('Content-Security-Policy', DOCUMENT_CSP);
    // On the website's own address "includeSubDomains" would speak for every other one as well.
    if (!isDev) response.headers.set('Strict-Transport-Security', 'max-age=31536000');
  }
  // Google's answer carries a code in the address. These headers win over the route's own.
  if (request.nextUrl.pathname === '/api/gmail/callback') {
    response.headers.set('Referrer-Policy', 'no-referrer');
  }
  // Where an app is connected: some apps open it in a window and wait to hear back from it.
  // Its address names the app's request, so it is not passed on or kept.
  if (request.nextUrl.pathname === '/oauth/authorize') {
    response.headers.set('Cross-Origin-Opener-Policy', 'unsafe-none');
    response.headers.set('Referrer-Policy', 'same-origin');
    response.headers.set('Cache-Control', 'private, no-store');
  }
  return response;
}

function isStaffPathWithoutCookie(request: NextRequest): boolean {
  if (!/^\/staff(\/|$)/i.test(request.nextUrl.pathname)) return false;
  return !request.cookies.has(STAFF_COOKIE) && !request.cookies.has(`__Host-${STAFF_COOKIE}`);
}

export const config = {
  // Everything except the files of the build, which need no page policy. Requests a browser
  // makes ahead of time (prefetches) are not left out: their answers are pages too.
  matcher: ['/((?!_next/static|_next/image|favicon.ico).*)'],
};
