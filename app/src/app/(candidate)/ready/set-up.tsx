import { ButtonLink, Card, EmptyState, Wide } from '@/components/ui';
import { getMatchReadiness } from '@/modules/matching';
import { SetUpLink } from '../SetUpLink';

/** What has to be there before a job can be made ready. Null: all of it is. */
export async function missingFirst(userId: number) {
  const { status } = await getMatchReadiness(userId);
  if (status !== 'no_profile' && status !== 'no_preferences') return null;
  return (
    <Card data-edge>
      {status === 'no_profile' ? (
        <EmptyState
          art="resume"
          title="Your profile isn't confirmed yet"
          tall
          action={<SetUpLink userId={userId} />}
        >
          <Wide>Each resume is made from facts you have checked. Add your resume first.</Wide>
        </EmptyState>
      ) : (
        <EmptyState
          art="welcome"
          title="Say what you are looking for"
          tall
          action={
            <ButtonLink href="/preferences" variant="primary">
              Set your preferences
            </ButtonLink>
          }
        >
          <Wide>Jobs are found by the roles, places and pay you want.</Wide>
        </EmptyState>
      )}
    </Card>
  );
}
