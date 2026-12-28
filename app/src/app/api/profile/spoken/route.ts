import { z } from 'zod';
import { requireRole } from '@/lib/auth';
import { errors } from '@/lib/errors';
import { assertSameOrigin, errorResponse, json, readUpload } from '@/lib/http/api';
import {
  QUESTION_IDS,
  SET_BYTES,
  assertMaySend,
  getSpokenState,
  isSpokenOn,
  sendAnswers,
  type GivenAnswer,
} from '@/modules/spoken';

const secondsSchema = z
  .string()
  .regex(/^\d{1,3}(\.\d{1,3})?$/)
  .transform(Number);
const UNREADABLE = 'Your answers could not be read. Try again.';

/** All five answers at once: a sound or typed words for each question, or nothing. */
export async function POST(request: Request): Promise<Response> {
  try {
    assertSameOrigin(request);
    const user = await requireRole('candidate');
    if (!isSpokenOn()) await assertMaySend(user.id);
    const { form } = await readUpload(request, 'clientKey', {
      maxBytes: SET_BYTES + 64 * 1024,
      tooBig: 'Your recordings are too large together. Record shorter answers, or type some.',
    });
    const clientKey = z.uuid().safeParse(form.get('clientKey'));
    if (!clientKey.success) throw errors.validation(UNREADABLE);
    const answers: GivenAnswer[] = [];
    for (const question of QUESTION_IDS) {
      const sound = form.get(`sound.${question}`);
      const typed = form.get(`typed.${question}`);
      if (sound instanceof File) {
        const seconds = secondsSchema.safeParse(form.get(`seconds.${question}`));
        if (!seconds.success) throw errors.validation(UNREADABLE);
        answers.push({
          question,
          bytes: new Uint8Array(await sound.arrayBuffer()),
          contentType: sound.type,
          seconds: seconds.data,
        });
      } else if (typeof typed === 'string') {
        answers.push({ question, typed });
      }
    }
    await sendAnswers(user.id, { clientKey: clientKey.data, answers });
    return json({ ok: true }, 201);
  } catch (error) {
    return errorResponse(error, 'spoken.send_failed');
  }
}

/** Polled while the answers are written up. Says only how far it is, never what was said. */
export async function GET(_request: Request): Promise<Response> {
  try {
    const user = await requireRole('candidate');
    const state = await getSpokenState(user.id);
    return json({
      stage: state.stage,
      isHeard: state.stage === 'writing' ? state.isHeard : undefined,
    });
  } catch (error) {
    return errorResponse(error, 'spoken.status_failed');
  }
}
