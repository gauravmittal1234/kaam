import { requireRole } from '@/lib/auth';
import { errorResponse, json } from '@/lib/http/api';
import { getOnboardingState } from '@/modules/profile';

/** Polled by the onboarding screen while a resume is being read. Says only the stage. */
export async function GET(_request: Request): Promise<Response> {
  try {
    const user = await requireRole('candidate');
    const state = await getOnboardingState(user.id);
    return json({ stage: state.stage });
  } catch (error) {
    return errorResponse(error, 'resume.status_failed');
  }
}
