import { ButtonLink, Card, EmptyState, PageHeader, Stack } from '@/components/ui';
import { isBookingOn } from '@/modules/insiders';
import { NotOpenYet } from '@/modules/insiders/components';

/** One answer for what does not exist, what is not the caller's, and an insider they may not see. */
export default function InsiderNotFound() {
  return (
    <Stack>
      <PageHeader title="Not found" />
      <NotOpenYet isBookingOn={isBookingOn()} />
      <Card>
        <EmptyState
          art="nothing"
          title="This is not here"
          tall
          action={
            <ButtonLink href="/insiders" variant="primary">
              Go to insiders
            </ButtonLink>
          }
        >
          The link may be wrong, or the insider may have stopped offering sessions.
        </EmptyState>
      </Card>
    </Stack>
  );
}
