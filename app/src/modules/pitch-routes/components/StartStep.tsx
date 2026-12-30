import type { ReactNode } from 'react';
import { Card, Icon, PageHeader, Stack, type IconName } from '@/components/ui';
import { shownName } from '@/lib/shown-name';
import { StartWriting } from '@/modules/pitch/components';
import type { Writer } from '@/modules/pitch';
import { PITCH_STEPS } from '@/modules/pitch/types';
import { shortDay, type PitchRoute } from '../types';
import styles from './start.module.css';

interface Role {
  id: number;
  title: string;
  companyName: string;
}

/** What the first step says for each way: where it goes, whether that is open, and what it means. */
function say(
  route: PitchRoute,
  { companyName }: Role,
  looksForPeople: boolean,
): { icon: IconName; title: string; state: string; text: ReactNode } {
  // Only where it is so: with the finder off no name is looked for.
  const andLook = looksForPeople
    ? ' While it is written, we also look for a person to name. You choose who gets it.'
    : '';
  switch (route.kind) {
    case 'rolish':
      return {
        icon: 'check',
        title: `The hiring team at ${shownName(companyName)}, on Rolish`,
        state: 'Open today',
        text: 'They take applications here, so no email address is needed.',
      };
    case 'person':
    case 'inbox': {
      const { name, email } = route.to ?? { name: null, email: '' };
      return {
        icon: route.kind === 'inbox' ? 'send' : 'user',
        title: route.kind === 'inbox' ? 'Their careers inbox' : (name ?? 'A person there'),
        state: route.opensOn ? `Can go from ${shortDay(route.opensOn)}` : 'Open today',
        // The reason names the address itself.
        text: route.reason ?? (
          <>
            <b>{email}</b>
            {`. It goes from your own mailbox, once you have read it.${andLook}`}
          </>
        ),
      };
    }
    case 'none':
      return {
        icon: 'search',
        title: 'We look for the right inbox',
        state: 'While it is written',
        text: `We read ${shownName(companyName)}’s own site for an address. ${
          route.applyUrl
            ? 'If there is none, your pitch is ready to use on their application page.'
            : 'If there is none, you can add somebody, or copy your pitch and send it yourself.'
        }`,
      };
    case 'closed':
      return {
        icon: 'lock',
        title: 'It cannot go out now',
        state: 'Closed',
        text: 'The job is no longer open, or the company is on hold while Rolish checks it. Nothing can be sent there for now.',
      };
  }
}

/** The first of the three steps of a pitch, asked before anything is written. */
export function StartStep({
  role,
  route,
  knownCount,
  canDraft,
  chosen,
  looksForPeople,
  left,
  ownNote,
  canOwn,
  usedUp,
}: {
  role: Role;
  route: PitchRoute;
  /** People the candidate knows at the company. */
  knownCount: number;
  /** Rolish can write it. */
  canDraft: boolean;
  /** Who writes their drafts, as they set it. */
  chosen: Writer;
  looksForPeople: boolean;
  /** How many more they can start, where that is counted. */
  left?: ReactNode;
  /** Whether a pitch by their own AI uses one up. */
  ownNote: string | null;
  /** Their own AI can write it: it is not counted, or there is one left. */
  canOwn: boolean;
  /** Shown first when Rolish has written all it may for now. */
  usedUp?: ReactNode;
}) {
  const { icon, title, state, text } = say(route, role, looksForPeople);
  const isWaiting = route.opensOn !== null;
  const others: { key: string; icon: IconName; text: ReactNode }[] = [];
  if (knownCount > 0)
    others.push({
      key: 'known',
      icon: 'people',
      text: (
        <>
          You know {knownCount.toLocaleString('en-IN')} {knownCount === 1 ? 'person' : 'people'}{' '}
          there. <a href={`/matches/${role.id}#known-people`}>Write them a note</a>
        </>
      ),
    });
  // With no address yet, the words above already say what else there is.
  if (route.to) {
    if (route.applyUrl)
      others.push({
        key: 'page',
        icon: 'external',
        text: isWaiting
          ? 'Use it on their own page today, without waiting.'
          : 'Or use it on their own page.',
      });
    others.push({
      key: 'add',
      icon: 'plus',
      text: 'Or add somebody whose work email you know, once it is written.',
    });
  }
  return (
    <div className={styles.column}>
      <Stack>
        <PageHeader
          isRecord
          title={`Pitch for ${role.title}`}
          subtitle={role.companyName}
          back={{ href: `/matches/${role.id}`, label: 'The job' }}
        />
        {route.kind === 'closed' ? null : usedUp}
        <Card className={styles.start} data-testid="start-step">
          <ol className={styles.steps} aria-label="The steps of a pitch">
            {PITCH_STEPS.map((name, index) => (
              <li key={name} aria-current={index === 0 ? 'step' : undefined}>
                <span aria-hidden="true">{index + 1}</span>
                {name}
              </li>
            ))}
          </ol>
          <section className={styles.to} data-kind={route.kind} data-testid="start-route">
            <span className={styles.icon} aria-hidden="true">
              <Icon name={icon} />
            </span>
            <div>
              <p
                className={styles.state}
                data-open={route.isOpen || undefined}
                data-quiet={route.kind === 'none' || undefined}
              >
                {state}
              </p>
              <h2>{title}</h2>
              <p>{text}</p>
            </div>
          </section>
          {route.kind === 'closed' || (usedUp && !canOwn) ? null : (
            <div className={styles.go}>
              <StartWriting
                roleId={role.id}
                chosen={chosen}
                rolishOff={
                  canDraft
                    ? usedUp
                      ? 'You have used the drafts you had here for now.'
                      : null
                    : 'Switched off right now. Nothing is wrong on your side.'
                }
                rolishNote={left}
                ownNote={ownNote}
              >
                <p>
                  {isWaiting ? 'It waits here until then. ' : ''}Nothing is sent until you have read
                  it.
                </p>
              </StartWriting>
            </div>
          )}
          {others.length > 0 ? (
            <ul className={styles.others} aria-label="Other ways">
              {others.map((other) => (
                <li key={other.key}>
                  <Icon name={other.icon} size="sm" />
                  <span>{other.text}</span>
                </li>
              ))}
            </ul>
          ) : null}
        </Card>
      </Stack>
    </div>
  );
}
