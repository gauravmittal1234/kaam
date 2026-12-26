import { errors } from '@/lib/errors';
import { readBodyWithin } from './api';

/**
 * For the few endpoints the public website, on another address, may post to: from its
 * script (JSON, answered with CORS headers) or as a plain form (answered with a redirect).
 * They never read a cookie, so no `Access-Control-Allow-Credentials` is ever sent.
 */

const MAX_BYTES = 8 * 1024;

/** Allowed only for exactly this origin. Any other site gets no permission from the browser. */
export function corsHeaders(request: Request, siteOrigin: string | null): Record<string, string> {
  const base = { Vary: 'Origin', 'Cache-Control': 'private, no-store' };
  if (siteOrigin === null || request.headers.get('origin') !== siteOrigin) return base;
  return { ...base, 'Access-Control-Allow-Origin': siteOrigin };
}

export function preflight(request: Request, siteOrigin: string | null): Response {
  const headers = corsHeaders(request, siteOrigin);
  if (!('Access-Control-Allow-Origin' in headers))
    return new Response(null, { status: 403, headers });
  return new Response(null, {
    status: 204,
    headers: {
      ...headers,
      'Access-Control-Allow-Methods': 'POST',
      'Access-Control-Allow-Headers': 'Content-Type',
      'Access-Control-Max-Age': '600',
    },
  });
}

export const isPlainForm = (request: Request): boolean =>
  /^application\/x-www-form-urlencoded\b/i.test(request.headers.get('content-type') ?? '');

/** The fields of a small JSON object or form. Refuses any page but the website's own. */
export async function readSitePost(
  request: Request,
  siteOrigin: string | null,
): Promise<Record<string, unknown>> {
  if (siteOrigin === null || request.headers.get('origin') !== siteOrigin) {
    throw errors.forbidden('This form only works on our own website.');
  }
  const isForm = isPlainForm(request);
  if (!isForm && !/^application\/json\b/i.test(request.headers.get('content-type') ?? '')) {
    throw errors.validation('The form could not be read. Try again.');
  }
  const bytes = await readBodyWithin(request, {
    maxBytes: MAX_BYTES,
    tooBig: 'That is too long. Shorten it and try again.',
  });
  const text = new TextDecoder().decode(bytes);
  if (isForm) return Object.fromEntries(new URLSearchParams(text));
  try {
    const value: unknown = JSON.parse(text);
    if (value && typeof value === 'object' && !Array.isArray(value)) {
      return value as Record<string, unknown>;
    }
  } catch {
    // Said below, without the text.
  }
  throw errors.validation('The form could not be read. Try again.');
}
