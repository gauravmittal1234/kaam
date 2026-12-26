import { KIND_LABEL, readConfirmLink } from '@/modules/waitlist';
import { confirmPlaceAction } from '../../actions';
import { LinkCard } from '../../LinkCard';
import { Message } from '../../Message';
import styles from '../../waitlist.module.css';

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
  if (link.state === 'confirmed') return <Message title={DONE.title}>{DONE.body}</Message>;
  return (
    <LinkCard
      action={confirmPlaceAction}
      token={token}
      isDead={link.state === 'dead'}
      ask={{
        title: 'Confirm your place',
        body: 'One more step: check these details, then press the button to join the early-access list with the address this link was sent to.',
      }}
      details={
        link.state === 'ready' ? (
          <>
            {/* Someone else may have typed these words: they are plain text, never a link. */}
            <dl className={styles.details}>
              <dt>Name</dt>
              <dd>{link.name}</dd>
              <dt>Joining as</dt>
              <dd>{KIND_LABEL[link.kind]}</dd>
              {link.wanted ? (
                <>
                  <dt>Role or company</dt>
                  <dd>{link.wanted}</dd>
                </>
              ) : null}
            </dl>
            <p className="sm mute">
              Not what you typed? Then someone else used your address. Do not confirm: fill in the
              form on our website again and use the link in the new email.
            </p>
          </>
        ) : null
      }
      button="Confirm my place"
      done={DONE}
      dead={DEAD}
    />
  );
}
