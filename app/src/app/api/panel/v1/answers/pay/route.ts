import { nothingSchema } from '@/modules/panel/contract';
import { panelRoute } from '@/modules/panel/http';
import { getPay } from '@/modules/panel/answers';

/** Their pay, only when they press the button that shows it. */
export async function POST(request: Request): Promise<Response> {
  return panelRoute('panel.pay_failed', request, nothingSchema, (holder) => getPay(holder.userId));
}
