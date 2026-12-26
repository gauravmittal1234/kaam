import { tokenRoute } from '@/modules/notetaker/http';
import { revokeOwnToken } from '@/modules/notetaker/pairing';

/** The extension's "Disconnect". */
export async function POST(request: Request): Promise<Response> {
  return tokenRoute('notetaker.revoke_failed', request, async (holder) => {
    await revokeOwnToken(holder);
    return { revoked: true };
  });
}
