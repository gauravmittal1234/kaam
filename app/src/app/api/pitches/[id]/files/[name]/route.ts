import { requireRole } from '@/lib/auth';
import { errors } from '@/lib/errors';
import { errorResponse, parseId } from '@/lib/http/api';
import { getPitchDocuments } from '@/modules/pitch';
import { downloadOf, pitchCaseStudyFile, pitchResumeFile } from '@/modules/resumes';

const MAKE = {
  'resume.pdf': (words) => pitchResumeFile(words, 'pdf'),
  'resume.docx': (words) => pitchResumeFile(words, 'docx'),
  'case-study.pdf': (words) => pitchCaseStudyFile(words),
} satisfies Record<string, (words: Parameters<typeof pitchCaseStudyFile>[0]) => Promise<unknown>>;

/** The documents of the caller's own pitch, as the files an email would carry. */
export async function GET(
  _request: Request,
  context: { params: Promise<{ id: string; name: string }> },
): Promise<Response> {
  try {
    const user = await requireRole('candidate');
    const { id, name } = await context.params;
    const make = Object.hasOwn(MAKE, name) ? MAKE[name as keyof typeof MAKE] : null;
    const pitchId = parseId(id);
    // Someone else's pitch answers exactly like one that does not exist.
    const words = make && pitchId !== null ? await getPitchDocuments(user.id, pitchId) : null;
    if (!make || !words) throw errors.notFound('That file was not found.');
    return downloadOf(await make(words));
  } catch (error) {
    return errorResponse(error, 'pitch.file_failed');
  }
}
