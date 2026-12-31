import { leaseNext } from '@/modules/apply';
import { nextRequestSchema } from '@/modules/apply/runner-contract';
import { panelRoute } from '@/modules/panel/http';

/** One approved application for this browser, for ten minutes. Or their usual resume to put back. */
export async function POST(request: Request): Promise<Response> {
  return panelRoute('panel.apply_next_failed', request, nextRequestSchema, (holder, body) =>
    leaseNext(holder.userId, holder.tokenId, body.sites),
  );
}
