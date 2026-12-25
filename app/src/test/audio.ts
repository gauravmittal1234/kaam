/** Bytes that start like a real recording of the given kind. Not playable; for upload checks. */
export function fakeAudio(kind: 'webm' | 'mp4' | 'ogg', size = 2048): Uint8Array {
  const bytes = new Uint8Array(size).fill(7);
  if (kind === 'webm') bytes.set([0x1a, 0x45, 0xdf, 0xa3]);
  if (kind === 'mp4') bytes.set([0, 0, 0, 0x1c, 0x66, 0x74, 0x79, 0x70]);
  if (kind === 'ogg') bytes.set([0x4f, 0x67, 0x67, 0x53]);
  return bytes;
}
