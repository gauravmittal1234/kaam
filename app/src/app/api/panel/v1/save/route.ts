import { savePersonRequestSchema } from '@/modules/panel/contract';
import { panelRoute } from '@/modules/panel/http';
import { savePerson } from '@/modules/panel/service';

/** Keep somebody in the person’s own network, as they typed it. */
export async function POST(request: Request): Promise<Response> {
  return panelRoute('panel.save_failed', request, savePersonRequestSchema, (holder, body) =>
    savePerson(holder.userId, body),
  );
}
