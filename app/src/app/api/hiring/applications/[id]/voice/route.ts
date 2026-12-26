import { errors } from '@/lib/errors';
import { errorResponse, parseId } from '@/lib/http/api';
import { fileResponse } from '@/lib/http/range';
import { readApplicationVoice, requireVerifiedHiring } from '@/modules/hiring';

/**
 * A verified hiring user plays the voice intro a candidate included with an application
 * to their company. Another company's application, one without a voice intro and a
 * malformed id all answer 404.
 */
export async function GET(
  request: Request,
  { params }: { params: Promise<{ id: string }> },
): Promise<Response> {
  try {
    const actor = await requireVerifiedHiring();
    const id = parseId((await params).id);
    const audio = id === null ? null : await readApplicationVoice(actor, id);
    if (!audio) throw errors.notFound();
    return fileResponse(request, { ...audio, disposition: 'inline' });
  } catch (error) {
    return errorResponse(error, 'hiring.voice_read_failed');
  }
}
