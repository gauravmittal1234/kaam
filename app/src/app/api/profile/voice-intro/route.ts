import { z } from 'zod';
import { requireRole } from '@/lib/auth';
import { errors } from '@/lib/errors';
import { assertSameOrigin, errorResponse, json, readUpload } from '@/lib/http/api';
import { LIMITS, saveVoiceIntro } from '@/modules/profile';

const TOO_BIG = 'That recording is too large. Record a shorter one.';
const durationSchema = z
  .string()
  .regex(/^\d{1,3}(\.\d{1,3})?$/)
  .transform(Number);

/** Save the candidate's recorded voice intro, replacing any earlier one. */
export async function POST(request: Request): Promise<Response> {
  try {
    assertSameOrigin(request);
    const user = await requireRole('candidate');
    const { form, file } = await readUpload(request, 'audio', {
      // Room for the multipart wrapping around a file of the largest allowed size.
      maxBytes: LIMITS.voiceBytes + 64 * 1024,
      tooBig: TOO_BIG,
    });
    const duration = durationSchema.safeParse(form.get('durationSeconds'));
    if (!file || !duration.success) {
      throw errors.validation('That recording could not be used. Record it again.');
    }
    if (file.size > LIMITS.voiceBytes) throw errors.validation(TOO_BIG);
    const saved = await saveVoiceIntro(user.id, {
      bytes: new Uint8Array(await file.arrayBuffer()),
      contentType: file.type,
      durationSeconds: duration.data,
    });
    return json({ id: saved.id, durationSeconds: saved.durationSeconds }, 201);
  } catch (error) {
    return errorResponse(error, 'voice_intro.upload_failed');
  }
}
