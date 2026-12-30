import { leaseNext } from '@/modules/apply';
import { nextRequestSchema } from '@/modules/apply/runner-contract';
import { panelRoute } from '@/modules/panel/http';

/** One approved application for this browser, for ten minutes. `task: null`: there is none. */
export async function POST(request: Request): Promise<Response> {
  return panelRoute(
    'panel.apply_next_failed',
    request,
    nextRequestSchema,
    async (holder, body) => ({
      task: await leaseNext(holder.userId, holder.tokenId, body.sites),
    }),
  );
}
