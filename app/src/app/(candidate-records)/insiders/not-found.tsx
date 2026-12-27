import { ButtonLink, Stack, StatusPage } from '@/components/ui';
import { paymentsMode } from '@/modules/insiders';
import { NotOpenYet } from '@/modules/insiders/components';

/** One answer for what does not exist, what is not the caller's, and an insider they may not see. */
export default function InsiderNotFound() {
  return (
    <Stack>
      <NotOpenYet mode={paymentsMode()} />
      <StatusPage
        title="This is not here"
        art="nothing"
        action={
          <ButtonLink href="/insiders" variant="primary">
            Go to insiders
          </ButtonLink>
        }
      >
        The link may be wrong, or the insider may have stopped offering sessions.
      </StatusPage>
    </Stack>
  );
}
