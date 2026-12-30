import { appliedRequestSchema } from '@/modules/panel/contract';
import { panelRoute } from '@/modules/panel/http';
import { setApplied } from '@/modules/panel/job';

/** "I applied there", with the day, or taking it back. */
export async function POST(request: Request): Promise<Response> {
  return panelRoute('panel.applied_failed', request, appliedRequestSchema, (holder, body) =>
    setApplied(holder.userId, body),
  );
}
