import { pairRequestSchema } from '@/modules/notetaker/contract';
import { refuse } from '@/modules/notetaker/failure';
import { addressOf, openRoute, readJson } from '@/modules/notetaker/http';
import { redeemPairingCode } from '@/modules/notetaker/pairing';

/** Exchange a pairing code for a token. The one call that needs no token. */
export async function POST(request: Request): Promise<Response> {
  return openRoute('notetaker.pair_failed', async () => {
    const body = pairRequestSchema.safeParse(await readJson(request));
    if (!body.success) throw refuse.invalid();
    return redeemPairingCode(body.data, { address: addressOf(request) });
  });
}
