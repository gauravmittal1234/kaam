import { requireRole } from '@/lib/auth';
import { errors } from '@/lib/errors';
import { assertSameOrigin, errorResponse, json, readUpload } from '@/lib/http/api';
import { importConnections, MAX_CONNECTIONS_FILE_BYTES } from '@/modules/network';

const TOO_BIG = 'That file is over 5 MB. A LinkedIn connections file is much smaller than that.';

/**
 * Upload the Connections file from a candidate's own LinkedIn export. The file is read
 * in memory, merged into the caller's connections and dropped: it is never stored. Its
 * own name and declared type are ignored; what counts is what is inside it.
 */
export async function POST(request: Request): Promise<Response> {
  try {
    assertSameOrigin(request);
    const user = await requireRole('candidate');
    const { file } = await readUpload(request, 'file', {
      maxBytes: MAX_CONNECTIONS_FILE_BYTES + 64 * 1024,
      tooBig: TOO_BIG,
    });
    if (!file) throw errors.validation('Choose your Connections.csv file to upload.');
    if (file.size > MAX_CONNECTIONS_FILE_BYTES) throw errors.validation(TOO_BIG);
    const summary = await importConnections(user.id, new Uint8Array(await file.arrayBuffer()));
    return json({ ok: true, summary }, 201);
  } catch (error) {
    return errorResponse(error, 'network.upload_failed');
  }
}
