import { personRequestSchema } from '@/modules/panel/contract';
import { panelRoute } from '@/modules/panel/http';
import { lookUpPerson } from '@/modules/panel/service';

/** Who has this profile address. A POST, so that the address stays out of URLs and logs. */
export async function POST(request: Request): Promise<Response> {
  return panelRoute('panel.person_failed', request, personRequestSchema, (holder, body) =>
    lookUpPerson(holder.userId, body.profileUrl),
  );
}
