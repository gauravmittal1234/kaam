import { ButtonLink, StatusPage } from '@/components/ui';

/** Where the website's forms lead without JavaScript. The same for every address. */
export default function SentPage() {
  return (
    <StatusPage
      title="Check your email"
      art="messages"
      action={
        <ButtonLink href="https://mail.google.com/" variant="primary" rel="noreferrer">
          Open Gmail
        </ButtonLink>
      }
      other="Nothing after a few minutes? Look in spam."
    >
      If the address can get an email from us, one is on its way. Press the button in it: nothing is
      done until you do.
    </StatusPage>
  );
}
