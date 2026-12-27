import { ButtonLink, StatusPage } from '@/components/ui';

/** One answer for a group that does not exist, one the caller is not in, and one that was closed. */
export default function GroupNotFound() {
  return (
    <StatusPage
      title="This was not found in your groups"
      art="nothing"
      action={
        <ButtonLink href="/groups" variant="primary">
          Go to your groups
        </ButtonLink>
      }
    >
      The link may be wrong, or you may not be a member of that group.
    </StatusPage>
  );
}
