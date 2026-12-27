import { dispositionFor } from './files';
import type { MadeFile } from './settings';

/** A person's own file as a download. Never kept by a browser or anything between. */
export const downloadOf = (file: MadeFile): Response =>
  new Response(file.bytes as Uint8Array<ArrayBuffer>, {
    headers: {
      'Content-Type': file.type,
      'Content-Disposition': dispositionFor(file.name),
      'Cache-Control': 'private, no-store',
      'X-Content-Type-Options': 'nosniff',
    },
  });
