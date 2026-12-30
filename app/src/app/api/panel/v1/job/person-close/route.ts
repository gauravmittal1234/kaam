import { closePersonRequestSchema } from '@/modules/panel/contract';
import { panelRoute } from '@/modules/panel/http';
import { closePerson } from '@/modules/panel/job';

/** A reminder is over, or somebody comes off a job. */
export async function POST(request: Request): Promise<Response> {
  return panelRoute(
    'panel.close_person_failed',
    request,
    closePersonRequestSchema,
    (holder, body) => closePerson(holder.userId, body),
  );
}
