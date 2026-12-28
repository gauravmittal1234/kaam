import { describe, expect, it } from 'vitest';
import { readUpload } from './api';

const BOUNDARY = 'rolishtestboundary';
const TOO_BIG = 'That file is too large.';

/** A multipart upload sent in pieces, with no Content-Length, as a chunked request is. */
function streamedUpload(fileBytes: number, chunkBytes = 64 * 1024) {
  const head = new TextEncoder().encode(
    `--${BOUNDARY}\r\nContent-Disposition: form-data; name="file"; filename="a.bin"\r\n` +
      'Content-Type: application/octet-stream\r\n\r\n',
  );
  const tail = new TextEncoder().encode(`\r\n--${BOUNDARY}--\r\n`);
  const state = { sent: 0, cancelled: false };
  let remaining = fileBytes;
  let stage: 'head' | 'file' | 'tail' | 'done' = 'head';
  const body = new ReadableStream<Uint8Array>({
    pull(controller) {
      if (stage === 'head') {
        stage = 'file';
        controller.enqueue(head);
      } else if (stage === 'file' && remaining > 0) {
        const size = Math.min(chunkBytes, remaining);
        remaining -= size;
        state.sent += size;
        controller.enqueue(new Uint8Array(size).fill(65));
      } else if (stage !== 'done') {
        stage = 'done';
        controller.enqueue(tail);
        controller.close();
      }
    },
    cancel() {
      state.cancelled = true;
    },
  });
  const request = new Request('http://localhost:3100/api/upload', {
    method: 'POST',
    body,
    headers: { 'content-type': `multipart/form-data; boundary=${BOUNDARY}` },
    duplex: 'half',
  } as RequestInit);
  return { request, state };
}

describe('readUpload', () => {
  it('reads a file that fits', async () => {
    const { request } = streamedUpload(100 * 1024);
    const { file } = await readUpload(request, 'file', { maxBytes: 1024 * 1024, tooBig: TOO_BIG });
    expect(file?.size).toBe(100 * 1024);
  });

  it('stops waiting for a body that does not come', async () => {
    const state = { cancelled: false };
    const request = new Request('http://localhost:3100/api/upload', {
      method: 'POST',
      body: new ReadableStream({ cancel: () => void (state.cancelled = true) }),
      duplex: 'half',
    } as RequestInit);
    await expect(
      readUpload(request, 'file', { maxBytes: 1024, tooBig: TOO_BIG, maxMs: 20 }),
    ).rejects.toMatchObject({ code: 'validation', message: expect.stringContaining('too long') });
    expect(state.cancelled).toBe(true);
  });

  it('stops reading a body with no declared length once it passes the limit', async () => {
    const { request, state } = streamedUpload(64 * 1024 * 1024);
    expect(request.headers.get('content-length')).toBeNull();
    await expect(
      readUpload(request, 'file', { maxBytes: 1024 * 1024, tooBig: TOO_BIG }),
    ).rejects.toMatchObject({ code: 'validation', message: TOO_BIG });
    // It gave up near the limit instead of taking all 64 MB into memory.
    expect(state.sent).toBeLessThan(2 * 1024 * 1024);
    expect(state.cancelled).toBe(true);
  });

  it('refuses a body that declares itself too large without reading it', async () => {
    const request = new Request('http://localhost:3100/api/upload', {
      method: 'POST',
      body: 'x',
      headers: {
        'content-type': `multipart/form-data; boundary=${BOUNDARY}`,
        'content-length': String(50 * 1024 * 1024),
      },
    });
    await expect(
      readUpload(request, 'file', { maxBytes: 1024 * 1024, tooBig: TOO_BIG }),
    ).rejects.toMatchObject({ code: 'validation', message: TOO_BIG });
  });

  it('answers plainly when the body is not a form', async () => {
    const request = new Request('http://localhost:3100/api/upload', {
      method: 'POST',
      body: 'not a form',
      headers: { 'content-type': 'text/plain' },
    });
    await expect(
      readUpload(request, 'file', { maxBytes: 1024, tooBig: TOO_BIG }),
    ).rejects.toMatchObject({ code: 'validation' });
  });
});
