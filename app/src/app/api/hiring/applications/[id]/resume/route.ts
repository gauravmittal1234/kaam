import { errors } from '@/lib/errors';
import { errorResponse, parseId } from '@/lib/http/api';
import { readApplicationResume, requireVerifiedHiring } from '@/modules/hiring';
import { downloadOf, pitchResumeFile } from '@/modules/resumes';

/**
 * The resume a candidate sent with an application to the caller's company, as a PDF of exactly
 * those words. No contact line: the candidate did not send one here. Another company's
 * application and a malformed id both answer 404.
 */
export async function GET(
  _request: Request,
  { params }: { params: Promise<{ id: string }> },
): Promise<Response> {
  try {
    const actor = await requireVerifiedHiring();
    const id = parseId((await params).id);
    const sent = id === null ? null : await readApplicationResume(actor, id);
    if (!sent) throw errors.notFound();
    return downloadOf(
      await pitchResumeFile(
        { ...sent, caseStudyTitle: null, caseStudyBody: '', resumeContact: [] },
        'pdf',
      ),
    );
  } catch (error) {
    return errorResponse(error, 'hiring.resume_file_failed');
  }
}
