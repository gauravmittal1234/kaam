import { ButtonLink, Card, CardHeader, EmptyState } from '@/components/ui';

/** The same answer for a record that does not exist and one that is another company's. */
export default function HiringRecordNotFound() {
  return (
    <Card>
      <CardHeader level={1} title="Not found" />
      <EmptyState
        title="This was not found"
        tall
        action={
          <ButtonLink href="/hiring" variant="primary">
            Go to hiring home
          </ButtonLink>
        }
      >
        The link may be wrong, or the record may belong to another company.
      </EmptyState>
    </Card>
  );
}
