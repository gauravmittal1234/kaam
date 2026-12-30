import { nothingSchema } from '@/modules/panel/contract';
import { panelRoute } from '@/modules/panel/http';
import { getToday } from '@/modules/panel/service';

/** What waits for the person, for the panel’s Today. */
export async function POST(request: Request): Promise<Response> {
  return panelRoute('panel.today_failed', request, nothingSchema, (holder) =>
    getToday(holder.userId),
  );
}
