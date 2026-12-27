import { messageRequestSchema } from '@/modules/panel/contract';
import { panelRoute } from '@/modules/panel/http';
import { writeMessage } from '@/modules/panel/service';

/** The words of a message for the candidate to copy and send. */
export async function POST(request: Request): Promise<Response> {
  return panelRoute('panel.message_failed', request, messageRequestSchema, (holder, body) =>
    writeMessage(holder.userId, body),
  );
}
