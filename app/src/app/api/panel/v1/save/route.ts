import { saveRequestSchema } from '@/modules/panel/contract';
import { panelRoute } from '@/modules/panel/http';
import { savePerson } from '@/modules/panel/service';

/** Keep where somebody works, as the candidate typed it. */
export async function POST(request: Request): Promise<Response> {
  return panelRoute('panel.save_failed', request, saveRequestSchema, (holder, body) =>
    savePerson(holder.userId, body),
  );
}
