import { openRequestSchema } from '@/modules/panel/contract';
import { panelRoute } from '@/modules/panel/http';
import { openJob } from '@/modules/panel/job';

/** One of the person’s jobs, or an open one on Rolish. */
export async function POST(request: Request): Promise<Response> {
  return panelRoute('panel.open_failed', request, openRequestSchema, (holder, body) =>
    openJob(holder.userId, body.roleId),
  );
}
