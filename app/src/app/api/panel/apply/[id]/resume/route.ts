import { getTaskResume } from '@/modules/apply';
import { refuse } from '@/modules/panel/failure';
import { panelRead } from '@/modules/panel/http';
import { downloadOf } from '@/modules/resumes';
import { taskIdOf } from '../task-id';

/** The approved resume as a PDF, for the browser that has the application now. */
export async function GET(
  request: Request,
  context: { params: Promise<{ id: string }> },
): Promise<Response> {
  return panelRead('panel.apply_resume_failed', request, async (holder) => {
    const id = taskIdOf((await context.params).id);
    if (id === null) throw refuse.notFound();
    return downloadOf(await getTaskResume(holder.userId, holder.tokenId, id));
  });
}
