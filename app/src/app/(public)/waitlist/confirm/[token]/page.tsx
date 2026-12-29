import { StatusPage } from '@/components/ui';
import { KIND_LABEL, readConfirmLink } from '@/modules/waitlist';
import { confirmPlaceAction } from '../../actions';
import { LinkCard } from '../../LinkCard';
import { HomeLink, WebsiteLink } from '../../WebsiteLink';
import styles from '../../waitlist.module.css';

const DONE = {
  title: 'You are on the list',
  body: 'We will write to you when your group opens. Every email has a link for leaving the list.',
};
const ASKED = {
  title: 'We have your request',
  body: 'We write to this address when there is a place for you. We cannot say when, and cannot promise one. Every email has a link that deletes your address.',
};
const DEAD = {
  title: 'This link does not work any more',
  body: 'It may be older than 2 days, or replaced by a newer email. You can fill in the form again.',
};

/** Opening this page changes nothing: mail scanners open links. The button confirms. */
export default async function ConfirmPage({ params }: PageProps<'/waitlist/confirm/[token]'>) {
  const { token } = await params;
  const link = await readConfirmLink(token);
  const isInvite = link.state !== 'dead' && link.isInvite;
  const done = isInvite ? ASKED : DONE;
  if (link.state === 'confirmed') {
    return (
      <StatusPage title={done.title} art="welcome" tone="good" action={<HomeLink />}>
        {done.body}
      </StatusPage>
    );
  }
  return (
    <LinkCard
      action={confirmPlaceAction}
      token={token}
      isDead={link.state === 'dead'}
      ask={
        isInvite
          ? {
              title: 'Do you want an invite?',
              body: 'Press the button and Rolish keeps the address this link was sent to, to write to you about an invite.',
            }
          : {
              title: 'Confirm your place',
              body: 'Check these details, then join the list with the address this link was sent to.',
            }
      }
      details={
        link.state === 'ready' ? (
          <>
            {/* Someone else may have typed these words: they are plain text, never a link. */}
            <dl className={styles.details}>
              {link.name ? (
                <div>
                  <dt>Name</dt>
                  <dd>{link.name}</dd>
                </div>
              ) : null}
              <div>
                <dt>{isInvite ? 'You are' : 'Joining as'}</dt>
                <dd>
                  {isInvite && link.kind === 'candidate'
                    ? 'Looking for work'
                    : KIND_LABEL[link.kind]}
                </dd>
              </div>
              {link.wanted ? (
                <div>
                  <dt>Role or company</dt>
                  <dd>{link.wanted}</dd>
                </div>
              ) : null}
            </dl>
            <p className={styles.not}>
              Not what you typed? Then someone else used your address: do not confirm. Fill in the
              form again and use the link in the new email.
            </p>
          </>
        ) : null
      }
      button={isInvite ? 'Yes, I want an invite' : 'Confirm my place'}
      done={done}
      doneArt="welcome"
      dead={DEAD}
      home={<HomeLink />}
      next={<WebsiteLink>Open the form</WebsiteLink>}
    />
  );
}
