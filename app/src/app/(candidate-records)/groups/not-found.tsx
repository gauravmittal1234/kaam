import { ButtonLink, Card, EmptyState, PageHeader, Stack } from '@/components/ui';

/** One answer for a group that does not exist, one the caller is not in, and one that was closed. */
export default function GroupNotFound() {
  return (
    <Stack>
      <PageHeader title="Not found" />
      <Card>
        <EmptyState
          art="nothing"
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
    </Stack>
  );
}
