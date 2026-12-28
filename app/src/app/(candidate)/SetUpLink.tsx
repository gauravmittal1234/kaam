import { ButtonLink } from '@/components/ui';
import { getOnboardingState } from '@/modules/profile';

/** The one way in for somebody without a profile, with the same words on every empty page. */
export const setUpWords = (hasStarted: boolean) =>
  hasStarted ? 'Continue setting up' : 'Add your resume';

export async function SetUpLink({ userId }: { userId: number }) {
  const { stage } = await getOnboardingState(userId);
  return (
    <ButtonLink href="/onboarding" variant="primary">
      {setUpWords(stage !== 'start')}
    </ButtonLink>
  );
}
