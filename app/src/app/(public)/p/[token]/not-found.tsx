import { Shell } from '@/components/shell/Shell';
import { TopBar } from '@/components/shell/TopBar';
import { ButtonLink, StatusPage } from '@/components/ui';
import { getConfig } from '@/lib/config';

/** For whoever a pitch was sent to. The same for a page that is off and one that never was. */
export default function PitchPageNotFound() {
  const { appName } = getConfig();
  return (
    <>
      <TopBar appName={appName} homeHref="/" />
      <Shell>
        <StatusPage
          title="This case study is not available"
          art="nothing"
          action={
            <ButtonLink href="/" variant="primary">
              Go to {appName}
            </ButtonLink>
          }
        >
          The person who wrote it may have taken it down. You can reply to their email and ask.
        </StatusPage>
      </Shell>
    </>
  );
}
