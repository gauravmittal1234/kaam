import { Message } from '../Message';

/** Where the website's forms lead without JavaScript. The same for every address. */
export default function SentPage() {
  return (
    <Message title="Check your email">
      If the address can get an email from us, one is on its way. Open the link in it and press the
      button there: nothing is done until you do. If nothing comes in a few minutes, look in spam.
    </Message>
  );
}
