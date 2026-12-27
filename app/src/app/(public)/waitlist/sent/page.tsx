import { StatusPage } from '@/components/ui';

/** Where the website's forms lead without JavaScript. The same for every address. */
export default function SentPage() {
  return (
    <StatusPage
      title="Check your email"
      art="messages"
      other="Nothing after a few minutes? Look in spam."
    >
      If the address can get an email from us, one is on its way. Press the button in it: nothing is
      done until you do.
    </StatusPage>
  );
}
