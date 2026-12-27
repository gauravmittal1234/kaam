import { StatusPage } from '@/components/ui';
import { WebsiteLink } from '../WebsiteLink';

export default function ProblemPage() {
  return (
    <StatusPage
      title="That did not go through"
      art="nothing"
      action={<WebsiteLink>Back to the form</WebsiteLink>}
      other="Still failing? Wait an hour: the form has limits against misuse."
    >
      Check that your name and email are filled in and the box is ticked, then try again.
    </StatusPage>
  );
}
