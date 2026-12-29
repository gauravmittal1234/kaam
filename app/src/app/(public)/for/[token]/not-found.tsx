import { Shell } from '@/components/shell/Shell';
import { ButtonLink, StatusPage } from '@/components/ui';
import { getConfig } from '@/lib/config';

/** The same for a page that was taken down and one that never was. */
export default function FitPageNotFound() {
  const { appName } = getConfig();
  return (
    <Shell narrow>
      <StatusPage
        title="This page is not available"
        art="nothing"
        action={
          <ButtonLink href="/" variant="outline" prefetch={false}>
            Go to {appName}
          </ButtonLink>
        }
      >
        Its author may have taken it down. Reply to the message this link came in and ask.
      </StatusPage>
    </Shell>
  );
}
