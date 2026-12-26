import { readConfirmLink } from '@/modules/waitlist';
import { confirmPlaceAction } from '../../actions';
import { LinkCard } from '../../LinkCard';
import { Message } from '../../Message';

const DONE = {
  title: 'You are on the list',
  body: 'We will write to you when your group opens. Every email from us has a link for leaving the list.',
};
const DEAD = {
  title: 'This link does not work any more',
  body: 'It may be older than 2 days, replaced by a newer email, or its request may have been deleted. You can fill in the form on our website again.',
};

/** Opening this page changes nothing: mail scanners open links. The button confirms. */
export default async function ConfirmPage({ params }: PageProps<'/waitlist/confirm/[token]'>) {
  const { token } = await params;
  const link = await readConfirmLink(token);
  if (link === 'dead') return <Message title={DEAD.title}>{DEAD.body}</Message>;
  if (link === 'confirmed') return <Message title={DONE.title}>{DONE.body}</Message>;
  return (
    <LinkCard
      action={confirmPlaceAction}
      token={token}
      ask={{
        title: 'Confirm your place',
        body: 'One more step: press the button to join the early-access list with the address this link was sent to.',
      }}
      button="Confirm my place"
      done={DONE}
      dead={DEAD}
    />
  );
}
