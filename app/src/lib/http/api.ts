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

/** Refuse a body the sender says is larger than `maxBytes`, before reading any of it. */
export function assertBodyWithin(request: Request, maxBytes: number, message: string): void {
  const declared = Number(request.headers.get('content-length') ?? '0');
  if (Number.isFinite(declared) && declared > maxBytes) throw errors.validation(message);
}

const idSchema = z.string().regex(/^[1-9]\d{0,9}$/);

/** A positive whole-number id from a route segment, or null if it is anything else. */
export function parseId(value: string): number | null {
  const parsed = idSchema.safeParse(value);
  if (!parsed.success) return null;
  const id = Number(parsed.data);
  return id <= 2_147_483_647 ? id : null;
}

/** An uploaded file from a multipart form, or null when the field is missing or is text. */
export async function readUpload(
  request: Request,
  field: string,
): Promise<{ form: FormData; file: File | null }> {
  let form: FormData;
  try {
    form = await request.formData();
  } catch {
    throw errors.validation('The upload could not be read. Try again.');
  }
  const value = form.get(field);
  return { form, file: value instanceof File ? value : null };
}
