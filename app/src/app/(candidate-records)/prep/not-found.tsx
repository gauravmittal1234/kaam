import Link from 'next/link';
import { ButtonLink, StatusPage } from '@/components/ui';

/** The same answer for one that does not exist and one that is someone else's. */
export default function PrepNotFound() {
  return (
    <StatusPage
      title="This interview prep was not found"
      art="lost"
      action={
        <ButtonLink href="/prep" variant="primary">
          Go to interview prep
        </ButtonLink>
      }
      other={<Link href="/prep/new">Prepare for another interview</Link>}
    >
      The link may be wrong, or you deleted it.
    </StatusPage>
  );
}
