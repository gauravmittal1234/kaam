import { ButtonLink, StatusPage } from '@/components/ui';

/** The same answer for a record that does not exist and one that is another company's. */
export default function HiringRecordNotFound() {
  return (
    <StatusPage
      title="There is nothing at this address"
      art="nothing"
      action={
        <ButtonLink href="/hiring" variant="primary">
          Go to hiring home
        </ButtonLink>
      }
    >
      The link may be wrong, or it may belong to another company.
    </StatusPage>
  );
}
