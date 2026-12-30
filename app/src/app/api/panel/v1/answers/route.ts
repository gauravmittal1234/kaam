import { answersRequestSchema } from '@/modules/panel/contract';
import { panelRoute } from '@/modules/panel/http';
import { getAnswers } from '@/modules/panel/answers';

/** What application forms ask, to copy. Without pay. */
export async function POST(request: Request): Promise<Response> {
  return panelRoute('panel.answers_failed', request, answersRequestSchema, (holder, body) =>
    getAnswers(holder.userId, body.roleId),
  );
}
