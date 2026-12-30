import { callerOf, RequestLimiter } from '@/lib/http/limit';

/** What every answer under /r carries, whatever it says. */
export const headersFor = (contentType: string, isListed: boolean): Record<string, string> => ({
  'Content-Type': contentType,
  'Cache-Control': 'private, no-store',
  'X-Content-Type-Options': 'nosniff',
  ...(isListed ? {} : { 'X-Robots-Tag': 'noindex, nofollow, noarchive' }),
});

/** Plenty for a person, or an office behind one address; slow for a script guessing names. */
const limiter = new RequestLimiter(60);
/** One page may show two dozen pictures, and an office may open a few pages at once. */
const pictureLimiter = new RequestLimiter(600);

export const tooMany = (request: Request) => refuse(limiter, request);
export const tooManyPictures = (request: Request) => refuse(pictureLimiter, request);

function refuse(counted: RequestLimiter, request: Request): Response | null {
  if (counted.allows(callerOf(request))) return null;
  return new Response('Too many requests. Wait a minute and try again.', {
    status: 429,
    headers: { ...headersFor('text/plain; charset=utf-8', false), 'Retry-After': '60' },
  });
}
