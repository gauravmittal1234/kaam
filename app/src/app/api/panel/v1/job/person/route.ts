import { putPersonRequestSchema } from '@/modules/panel/contract';
import { panelRoute } from '@/modules/panel/http';
import { putPerson } from '@/modules/panel/job';

/** Put somebody on a job. */
export async function POST(request: Request): Promise<Response> {
  return panelRoute('panel.put_person_failed', request, putPersonRequestSchema, (holder, body) =>
    putPerson(holder.userId, body.roleId, body.person),
  );
}
