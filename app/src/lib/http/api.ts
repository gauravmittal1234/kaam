import { z } from 'zod';
import { errors, isAppError, toPublicError } from '@/lib/errors';
import { getLogger } from '@/lib/logger';

/** Shared pieces for route handlers. */

const PRIVATE = { 'Cache-Control': 'private, no-store' };

export function json(body: unknown, status = 200): Response {
  return Response.json(body, { status, headers: PRIVATE });
}

/** Turn any error into a safe JSON answer. Unknown errors are logged and lose their detail. */
export function errorResponse(error: unknown, event: string): Response {
  if (!isAppError(error) || error.code === 'internal') getLogger().error(event, { err: error });
  const shown = toPublicError(error);
  return json({ error: shown.message }, shown.status);
}

/**
 * For requests that change something: the browser must say the request comes from
 * this site. (The session cookie is SameSite=Lax as well; this is a second check.)
 */
export function assertSameOrigin(request: Request): void {
  const origin = request.headers.get('origin');
  const host = request.headers.get('host');
  let originHost: string | null = null;
  try {
    originHost = origin ? new URL(origin).host : null;
  } catch {
    originHost = null;
  }
  if (!originHost || !host || originHost !== host) throw errors.forbidden();
}

const idSchema = z.string().regex(/^[1-9]\d{0,9}$/);

/** A positive whole-number id from a route segment, or null if it is anything else. */
export function parseId(value: string): number | null {
  const parsed = idSchema.safeParse(value);
  if (!parsed.success) return null;
  const id = Number(parsed.data);
  return id <= 2_147_483_647 ? id : null;
}

export interface UploadLimit {
  /** The most bytes the whole request body may hold (the file plus the form around it). */
  maxBytes: number;
  /** What to tell the sender when it is larger. */
  tooBig: string;
  /** Another error to refuse it with, for a route whose errors have a shape of their own. */
  refuse?: () => Error;
  /** Stop waiting for the body after this long. Left out: the server's own limit applies. */
  maxMs?: number;
}

/**
 * Read a request body into memory, but never more than `maxBytes` of it. A declared
 * length over the limit is refused before anything is read. A body with no declared
 * length (a chunked upload) is read piece by piece and dropped the moment it passes the
 * limit, so nobody can fill the server's memory by leaving the length out.
 */
export async function readBodyWithin(request: Request, limit: UploadLimit): Promise<Uint8Array> {
  const refusal = limit.refuse ?? (() => errors.validation(limit.tooBig));
  const declared = Number(request.headers.get('content-length') ?? '0');
  if (Number.isFinite(declared) && declared > limit.maxBytes) {
    throw refusal();
  }
  if (!request.body) return new Uint8Array(0);
  const reader = request.body.getReader();
  const chunks: Uint8Array[] = [];
  let total = 0;
  let isLate = false;
  const stop = () => reader.cancel().catch(() => undefined);
  const timer = setTimeout(
    () => {
      isLate = true;
      void stop();
    },
    limit.maxMs ?? 2 ** 31 - 1,
  );
  try {
    for (;;) {
      const { done, value } = await reader.read();
      if (isLate) throw errors.validation('The upload took too long. Try again.');
      if (done) break;
      total += value.byteLength;
      if (total > limit.maxBytes) {
        await stop();
        throw refusal();
      }
      chunks.push(value);
    }
  } finally {
    clearTimeout(timer);
  }
  const bytes = new Uint8Array(total);
  let offset = 0;
  for (const chunk of chunks) {
    bytes.set(chunk, offset);
    offset += chunk.byteLength;
  }
  return bytes;
}

/**
 * An uploaded file from a multipart form, or null when the field is missing or is text.
 * The body is held to `limit` while it is read, whatever length the sender declared.
 */
export async function readUpload(
  request: Request,
  field: string,
  limit: UploadLimit,
): Promise<{ form: FormData; file: File | null }> {
  const bytes = await readBodyWithin(request, limit);
  let form: FormData;
  try {
    form = await new Response(bytes as Uint8Array<ArrayBuffer>, {
      headers: { 'Content-Type': request.headers.get('content-type') ?? '' },
    }).formData();
  } catch {
    throw errors.validation('The upload could not be read. Try again.');
  }
  const value = form.get(field);
  return { form, file: value instanceof File ? value : null };
}
