import { z } from 'zod';
import { panelRoute } from '@/modules/panel/http';
import { revokeOwnPanelToken } from '@/modules/panel/pairing';

/** The panel's "Disconnect". */
export async function POST(request: Request): Promise<Response> {
  return panelRoute('panel.revoke_failed', request, z.object({}), async (holder) => {
    await revokeOwnPanelToken(holder);
    return { revoked: true };
  });
}
