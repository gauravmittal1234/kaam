import { requireRole } from '@/lib/auth';
import { errors } from '@/lib/errors';
import { errorResponse, parseId } from '@/lib/http/api';
import { fileResponse } from '@/lib/http/range';
import { readVoiceIntro } from '@/modules/profile';

/** A candidate plays back their own voice intro. Supports byte ranges. Anyone else's id answers 404. */
export async function GET(
  request: Request,
  { params }: { params: Promise<{ id: string }> },
): Promise<Response> {
  try {
    const user = await requireRole('candidate');
    const id = parseId((await params).id);
    const audio = id === null ? null : await readVoiceIntro(user.id, id);
    if (!audio) throw errors.notFound();
    return fileResponse(request, { ...audio, disposition: 'inline' });
  } catch (error) {
    return errorResponse(error, 'voice_intro.read_failed');
  }
}
