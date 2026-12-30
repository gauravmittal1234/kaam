import { saveJobRequestSchema } from '@/modules/panel/contract';
import { JOB_BYTES, panelRoute } from '@/modules/panel/http';
import { saveJob } from '@/modules/panel/job';

/** Keep the job on the page, and who raised it. */
export async function POST(request: Request): Promise<Response> {
  return panelRoute(
    'panel.save_job_failed',
    request,
    saveJobRequestSchema,
    (holder, body) => saveJob(holder.userId, body),
    { maxBytes: JOB_BYTES },
  );
}
