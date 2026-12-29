import { z } from 'zod';
import { requireRole } from '@/lib/auth';
import { errors } from '@/lib/errors';
import { assertSameOrigin, errorResponse, json, parseId, readUpload } from '@/lib/http/api';
import { giveAnswer, type Answer } from '@/modules/practice';
import { stageOf } from '@/modules/practice/stage';
import { ANSWER_BYTES } from '@/modules/practice/types';

const secondsSchema = z
  .string()
  .regex(/^\d{1,3}(\.\d{1,3})?$/)
  .transform(Number);
const UNREADABLE = 'Your answer could not be read. Try again.';

/**
 * One answer, said or typed. A recording is written down while the caller waits and is stored
 * nowhere: when that fails, the browser still has it and can send it again.
 */
export async function POST(
  request: Request,
  context: { params: Promise<{ id: string; answerId: string }> },
): Promise<Response> {
  try {
    assertSameOrigin(request);
    const user = await requireRole('candidate');
    const params = await context.params;
    const [id, answerId] = [parseId(params.id), parseId(params.answerId)];
    if (id === null || answerId === null) throw errors.notFound('That practice was not found.');
    const { form } = await readUpload(request, 'seconds', {
      maxBytes: ANSWER_BYTES + 32 * 1024,
      tooBig: 'That recording is too large. Say it a little shorter, or type it.',
    });
    const sound = form.get('sound');
    const typed = form.get('typed');
    let answer: Answer;
    if (sound instanceof File) {
      const seconds = secondsSchema.safeParse(form.get('seconds'));
      if (!seconds.success) throw errors.validation(UNREADABLE);
      answer = {
        bytes: new Uint8Array(await sound.arrayBuffer()),
        contentType: sound.type,
        seconds: seconds.data,
      };
    } else if (typeof typed === 'string') {
      answer = { typed };
    } else {
      throw errors.validation(UNREADABLE);
    }
    return json(stageOf(await giveAnswer(user.id, id, answerId, answer)), 201);
  } catch (error) {
    return errorResponse(error, 'practice.answer_failed');
  }
}
