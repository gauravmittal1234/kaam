import { MessagePage } from '@/components/forms/MessagePage';

/** Where the website's forms lead without JavaScript. The same for every address. */
export default function SentPage() {
  return (
    <MessagePage title="Check your email" icon="send">
      If the address can get an email from us, one is on its way. Open the link in it and press the
      button there: nothing is done until you do. If nothing comes in a few minutes, look in spam.
    </MessagePage>
  );
}
