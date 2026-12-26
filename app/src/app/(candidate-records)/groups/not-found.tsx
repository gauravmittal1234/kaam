import { ButtonLink, Card, CardHeader, EmptyState } from '@/components/ui';

/** One answer for a group that does not exist, one the caller is not in, and one that was closed. */
export default function GroupNotFound() {
  return (
    <Card>
      <CardHeader level={1} title="Not found" />
      <EmptyState
        title="This was not found in your groups"
        tall
        action={
          <ButtonLink href="/groups" variant="primary">
            Go to your groups
          </ButtonLink>
        }
      >
        The link may be wrong, or it may be for a group you are not a member of.
      </EmptyState>
    </Card>
  );
}
