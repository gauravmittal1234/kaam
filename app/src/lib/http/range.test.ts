import { describe, expect, it } from 'vitest';
import { fileResponse, parseRange } from './range';

describe('parseRange', () => {
  it.each([
    [null, 1000, null],
    ['bytes=0-99', 1000, { start: 0, end: 99 }],
    ['bytes=500-', 1000, { start: 500, end: 999 }],
    ['bytes=-200', 1000, { start: 800, end: 999 }],
    ['bytes=-5000', 1000, { start: 0, end: 999 }],
    ['bytes=0-5000', 1000, { start: 0, end: 999 }],
    ['bytes=999-999', 1000, { start: 999, end: 999 }],
    ['bytes=1000-', 1000, 'unsatisfiable'],
    ['bytes=-0', 1000, 'unsatisfiable'],
    ['bytes=0-', 0, 'unsatisfiable'],
    ['bytes=5-2', 1000, null],
    ['items=0-1', 1000, null],
    ['bytes=0-1,5-6', 1000, null],
    ['bytes=abc', 1000, null],
    ['bytes=-', 1000, null],
  ])('%s of %i bytes', (header, size, expected) => {
    expect(parseRange(header, size)).toEqual(expected);
  });
});

describe('fileResponse', () => {
  const bytes = new Uint8Array(Array.from({ length: 100 }, (_, index) => index));
  const request = (range?: string) =>
    new Request('http://localhost/file', { headers: range ? { Range: range } : {} });
  const options = { bytes, contentType: 'audio/webm', disposition: 'inline' as const };

  it('sends the whole file, private and typed, when no range is asked for', async () => {
    const response = fileResponse(request(), options);
    expect(response.status).toBe(200);
    expect(response.headers.get('Content-Type')).toBe('audio/webm');
    expect(response.headers.get('Content-Length')).toBe('100');
    expect(response.headers.get('Accept-Ranges')).toBe('bytes');
    expect(response.headers.get('Cache-Control')).toBe('private, no-store');
    expect(response.headers.get('X-Content-Type-Options')).toBe('nosniff');
    expect(response.headers.get('Content-Disposition')).toBe('inline');
    expect(new Uint8Array(await response.arrayBuffer())).toEqual(bytes);
  });

  it('sends part of the file for a range request', async () => {
    const response = fileResponse(request('bytes=10-19'), options);
    expect(response.status).toBe(206);
    expect(response.headers.get('Content-Range')).toBe('bytes 10-19/100');
    expect(response.headers.get('Content-Length')).toBe('10');
    expect([...new Uint8Array(await response.arrayBuffer())]).toEqual([
      10, 11, 12, 13, 14, 15, 16, 17, 18, 19,
    ]);
  });

  it('answers 416 when the range is past the end', () => {
    const response = fileResponse(request('bytes=100-'), options);
    expect(response.status).toBe(416);
    expect(response.headers.get('Content-Range')).toBe('bytes */100');
  });

  it('names a download with a fixed, safe file name', () => {
    const response = fileResponse(request(), {
      bytes,
      contentType: 'application/pdf',
      disposition: 'attachment',
      fileName: 'resume.pdf',
    });
    expect(response.headers.get('Content-Disposition')).toBe('attachment; filename="resume.pdf"');
  });
});
