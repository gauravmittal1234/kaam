/** Serving a private file, with support for the byte ranges audio players ask for. */

export interface ByteRange {
  start: number;
  /** Inclusive. */
  end: number;
}

/**
 * Read a single `Range: bytes=…` header. Returns null when there is no usable range
 * (serve the whole file), or 'unsatisfiable' when it lies outside the file (answer 416).
 * Several ranges in one request are treated as no range.
 */
export function parseRange(
  header: string | null,
  size: number,
): ByteRange | 'unsatisfiable' | null {
  if (!header) return null;
  const match = /^bytes=(\d*)-(\d*)$/.exec(header.trim());
  if (!match) return null;
  const [, first = '', last = ''] = match;
  if (first === '' && last === '') return null;

  if (first === '') {
    const suffix = Number(last);
    if (suffix === 0 || size === 0) return 'unsatisfiable';
    return { start: Math.max(0, size - suffix), end: size - 1 };
  }
  const start = Number(first);
  const end = last === '' ? size - 1 : Math.min(Number(last), size - 1);
  if (last !== '' && Number(last) < start) return null;
  if (start >= size) return 'unsatisfiable';
  return { start, end };
}

export interface FileResponseOptions {
  bytes: Uint8Array;
  /** Decided by our code, never taken from the uploader. */
  contentType: string;
  disposition: 'inline' | 'attachment';
  /** A fixed name of ours, e.g. "resume.pdf". Never a user-supplied name. */
  fileName?: string;
}

/** A response for a file only its owner may fetch: never cached by shared caches, never sniffed. */
export function fileResponse(request: Request, options: FileResponseOptions): Response {
  const { bytes, contentType, disposition, fileName } = options;
  const headers = new Headers({
    'Content-Type': contentType,
    'Accept-Ranges': 'bytes',
    'Cache-Control': 'private, no-store',
    'X-Content-Type-Options': 'nosniff',
    'Content-Disposition': fileName ? `${disposition}; filename="${fileName}"` : disposition,
  });
  const range = parseRange(request.headers.get('range'), bytes.length);
  if (range === 'unsatisfiable') {
    headers.set('Content-Range', `bytes */${bytes.length}`);
    headers.delete('Content-Type');
    return new Response(null, { status: 416, headers });
  }
  const body = range ? bytes.slice(range.start, range.end + 1) : bytes;
  headers.set('Content-Length', String(body.length));
  if (range) headers.set('Content-Range', `bytes ${range.start}-${range.end}/${bytes.length}`);
  return new Response(new Blob([body as Uint8Array<ArrayBuffer>]), {
    status: range ? 206 : 200,
    headers,
  });
}
