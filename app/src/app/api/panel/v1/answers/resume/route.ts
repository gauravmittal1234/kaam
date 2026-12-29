import { getAimedJob } from '@/app/(candidate)/resume/review/aim-jobs';
import { nothingSchema } from '@/modules/panel/contract';
import { refuse } from '@/modules/panel/failure';
import { panelRoute } from '@/modules/panel/http';
import { downloadOf, getResumeSettings, getResumeSource, makeResumeFile } from '@/modules/resumes';

/** The person's own resume as a PDF, for a form that asks for the file. */
export async function POST(request: Request): Promise<Response> {
  return panelRoute('panel.resume_failed', request, nothingSchema, async ({ userId }) => {
    const source = await getResumeSource(userId);
    const file =
      source &&
      (await makeResumeFile(
        userId,
        'pdf',
        await getAimedJob(userId, source.skills, await getResumeSettings(userId)),
      ));
    if (!file) throw refuse.notFound('Confirm your profile in Rolish first.');
    return downloadOf(file);
  });
}
