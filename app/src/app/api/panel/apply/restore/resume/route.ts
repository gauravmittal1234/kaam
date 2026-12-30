import { getRestoreFile } from '@/modules/apply';
import { panelRead } from '@/modules/panel/http';
import { downloadOf } from '@/modules/resumes';

/** Their usual resume, for the browser that puts it back now. */
export async function GET(request: Request): Promise<Response> {
  return panelRead('panel.apply_restore_file_failed', request, async (holder) =>
    downloadOf(await getRestoreFile(holder.userId, holder.tokenId)),
  );
}
