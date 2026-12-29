import { ButtonLink, StatusPage } from '@/components/ui';

/** The job is gone, or it was never one this candidate can pitch for. */
export default function PitchJobNotFound() {
  return (
    <StatusPage
      title="This job was not found"
      art="lost"
      action={
        <ButtonLink href="/matches" variant="primary">
          Go to your jobs
        </ButtonLink>
      }
    >
      The company may have taken it down, or the link may be wrong.
    </StatusPage>
  );
}
