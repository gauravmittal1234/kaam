import { reportRestore } from '@/modules/apply';
import { restoreReportSchema } from '@/modules/apply/runner-contract';
import { panelRoute } from '@/modules/panel/http';

/** How putting back their usual resume went. 409: not with this browser any more. */
export async function POST(request: Request): Promise<Response> {
  return panelRoute(
    'panel.apply_restore_failed',
    request,
    restoreReportSchema,
    async (holder, report) => {
      await reportRestore(holder.userId, holder.tokenId, report);
      return { done: true };
    },
  );
}
