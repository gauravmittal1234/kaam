import { stateRequestSchema } from '@/modules/panel/contract';
import { panelRoute } from '@/modules/panel/http';
import { setState } from '@/modules/panel/job';

/** "Save for later", "Not for me", and back. */
export async function POST(request: Request): Promise<Response> {
  return panelRoute('panel.state_failed', request, stateRequestSchema, (holder, body) =>
    setState(holder.userId, body.roleId, body.state),
  );
}
