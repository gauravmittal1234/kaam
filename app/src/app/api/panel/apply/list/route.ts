import { listForRunner } from '@/modules/apply';
import { listRequestSchema } from '@/modules/apply/runner-contract';
import { panelRoute } from '@/modules/panel/http';

/** What stands in line and what waits for this person, and the sites they switched on. */
export async function POST(request: Request): Promise<Response> {
  return panelRoute('panel.apply_list_failed', request, listRequestSchema, (holder) =>
    listForRunner(holder.userId),
  );
}
