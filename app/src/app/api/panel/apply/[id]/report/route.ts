import { reportTask } from '@/modules/apply';
import { reportSchema } from '@/modules/apply/runner-contract';
import { refuse } from '@/modules/panel/failure';
import { panelRoute } from '@/modules/panel/http';
import { taskIdOf } from '../task-id';

/** How it goes. 409: the application is not with this browser any more, and must not be sent. */
export async function POST(
  request: Request,
  context: { params: Promise<{ id: string }> },
): Promise<Response> {
  return panelRoute(
    'panel.apply_report_failed',
    request,
    reportSchema,
    async (holder, report) => {
      const id = taskIdOf((await context.params).id);
      if (id === null) throw refuse.notFound();
      await reportTask(holder.userId, holder.tokenId, id, report);
      return { done: true };
    },
    { maxBytes: 256 * 1024 },
  );
}
