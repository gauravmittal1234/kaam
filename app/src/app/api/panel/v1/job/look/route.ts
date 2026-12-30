import { lookRequestSchema } from '@/modules/panel/contract';
import { JOB_BYTES, panelRoute } from '@/modules/panel/http';
import { lookAtJob } from '@/modules/panel/job';

/** What Rolish knows of the job on the page, before it is saved. Nothing is kept. */
export async function POST(request: Request): Promise<Response> {
  return panelRoute(
    'panel.look_failed',
    request,
    lookRequestSchema,
    (holder, body) => lookAtJob(holder.userId, body.job),
    { maxBytes: JOB_BYTES },
  );
}
