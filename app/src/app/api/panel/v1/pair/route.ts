import { pairRequestSchema } from '@/modules/panel/contract';
import { openRoute } from '@/modules/panel/http';
import { redeemPanelCode } from '@/modules/panel/pairing';

/** Exchange a pairing code for a token. */
export async function POST(request: Request): Promise<Response> {
  return openRoute('panel.pair_failed', request, pairRequestSchema, (body, address) =>
    redeemPanelCode(body, { address }),
  );
}
