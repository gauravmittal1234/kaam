import { describe, expect, it } from 'vitest';
import { crc32, listZip, looksLikeZip, writeZip } from './zip';

const text = (bytes: Uint8Array | null | undefined) => bytes && new TextDecoder().decode(bytes);

describe('a small zip', () => {
  const zip = writeZip([
    { name: 'a.txt', content: 'one ₹' },
    { name: 'folder/b.txt', content: 'x'.repeat(100_000) },
  ]);

  it('reads back what was written', () => {
    expect(crc32(new TextEncoder().encode('123456789'))).toBe(0xcbf43926);
    expect(looksLikeZip(zip)).toBe(true);
    const files = listZip(zip);
    expect(files?.map((file) => file.name)).toEqual(['a.txt', 'folder/b.txt']);
    expect(text(files?.[0]?.read(100))).toBe('one ₹');
    expect(files?.[1]?.read(100_000)).toHaveLength(100_000);
  });

  it('never unpacks more than it is allowed to', () => {
    expect(listZip(zip)?.[1]?.read(99_999)).toBeNull();
  });

  it('answers null for anything damaged', () => {
    expect(listZip(new Uint8Array(0))).toBeNull();
    expect(listZip(new TextEncoder().encode('PK\u0003\u0004 nothing here at all'))).toBeNull();
    expect(listZip(zip.subarray(0, zip.length - 30))).toBeNull();
    expect(listZip(zip, 1)).toBeNull();
    for (let at = 0; at < zip.length; at += 7) {
      const broken = Buffer.from(zip);
      broken.writeUInt8((broken.readUInt8(at) + 131) % 256, at);
      // Any answer will do, as long as nothing is thrown.
      for (const file of listZip(broken) ?? []) file.read(200_000);
    }
  });
});
