import { ButtonLink, Card, EmptyState, Frame, PageHeader } from '@/components/ui';

/** The same answer for a record that does not exist and one that is another company's. */
export default function HiringRecordNotFound() {
  return (
    <Frame kind="single">
      <PageHeader title="Not found" />
      <Card>
        <EmptyState
          art="nothing"
          title="There is nothing at this address"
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
    </Frame>
  );
}
