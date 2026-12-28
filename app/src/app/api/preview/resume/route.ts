import { errors, isAppError, toPublicError } from '@/lib/errors';
import { assertSameOrigin, json, readUpload } from '@/lib/http/api';
import { callerOf, RequestLimiter } from '@/lib/http/limit';
import { getLogger } from '@/lib/logger';
import { ideasFor, isPreviewResumeOn, readResumeFile, readResumeText } from '@/modules/preview';
import { MAX_RESUME_BYTES } from '@/modules/preview/choices';

const TOO_BIG = 'That file is over 5 MB. Add a smaller one, or paste the text instead.';
const BUSY = 'Many people are doing this right now. Try again in a minute.';

const limiter = new RequestLimiter(10, 10 * 60_000);
/** Uploads held in memory at once: for everybody, and for one address (a phone network shares one). */
const MOST_IN_HAND = 6;
const MOST_EACH = 3;
const inHand = new Map<string | null, number>();

/**
 * A visitor's resume, compared with the jobs on their screen and forgotten. The answer goes back
 * to the same browser, and there is no other copy: nothing of the resume is stored, logged or put
 * in an address. Refused, before a byte of it is read, unless both settings are on.
 */
export async function POST(request: Request): Promise<Response> {
  if (!isPreviewResumeOn()) return json({ error: 'Not found.' }, 404);
  const caller = callerOf(request);
  let isCounted = false;
  try {
    assertSameOrigin(request);
    if (!limiter.allows(caller))
      throw errors.rateLimited('That is a lot of tries. Try again in ten minutes.');
    const mine = inHand.get(caller) ?? 0;
    const all = [...inHand.values()].reduce((sum, count) => sum + count, 0);
    if (all >= MOST_IN_HAND || (caller !== null && mine >= MOST_EACH))
      throw errors.rateLimited(BUSY);
    inHand.set(caller, mine + 1);
    isCounted = true;

    const { form, file } = await readUpload(request, 'file', {
      maxBytes: MAX_RESUME_BYTES + 64 * 1024,
      tooBig: TOO_BIG,
      maxMs: 60_000,
    });
    if (file && file.size > MAX_RESUME_BYTES) throw errors.validation(TOO_BIG);
    const text = form.get('text');
    const lines = file?.size
      ? await readResumeFile(new Uint8Array(await file.arrayBuffer()))
      : readResumeText(typeof text === 'string' ? text : '');
    return json({ ideas: await ideasFor(lines, form.getAll('role').map(Number)) });
  } catch (error) {
    // Only the kind of a fault is written down: its message could quote the resume.
    if (!isAppError(error) || error.code === 'internal')
      getLogger().error('preview.resume_failed', {
        kind: error instanceof Error ? error.name : 'unknown',
      });
    const shown = toPublicError(error);
    return json({ error: shown.message }, shown.status);
  } finally {
    if (isCounted) {
      const left = (inHand.get(caller) ?? 1) - 1;
      if (left > 0) inHand.set(caller, left);
      else inHand.delete(caller);
    }
  }
}
