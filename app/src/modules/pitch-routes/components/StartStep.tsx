import type { ReactNode } from 'react';
import { Card, Icon, PageHeader, Stack, type IconName, Said, Short, Wide } from '@/components/ui';
import phone from '@/components/ui/phone.module.css';
import { shownName } from '@/lib/shown-name';
import { StartWriting } from '@/modules/pitch/components';
import type { Writer } from '@/modules/pitch';
import { routeLine, shortDay, type PitchRoute } from '../types';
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
): { icon: IconName; title: ReactNode; state: string; text: ReactNode } | null {
  // Only where it is so: with the finder off no name is looked for.
  const andLook = looksForPeople
    ? ' While it is written, we also look for a person to name. You choose who gets it.'
    : '';
  switch (route.kind) {
    case 'rolish':
      return {
        icon: 'check',
        title: (
          <>
            <Said>The hiring</Said>
            <Short>Hiring</Short> team <Said>at {shownName(companyName)},</Said> on Rolish
          </>
        ),
        state: 'Open today',
        text: <Wide>They take applications here, so no email address is needed.</Wide>,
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
            <Wide>{`. It goes from your own mailbox, once you have read it.${andLook}`}</Wide>
          </>
        ),
      };
    }
    // One quiet line: there is nothing to decide here yet.
    case 'none':
      return null;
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
  const said = say(route, role, looksForPeople);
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
  const where = (
    <>
      {said ? (
        <section className={styles.to} data-kind={route.kind} data-testid="start-route">
          <span className={styles.icon} aria-hidden="true">
            <Icon name={said.icon} size="sm" />
          </span>
          <div>
            <p className={styles.state} data-open={route.isOpen || undefined}>
              {said.state}
            </p>
            <h2>{said.title}</h2>
            <p>{said.text}</p>
          </div>
        </section>
      ) : (
        <p className={styles.quiet} data-testid="start-route">
          <Said>{routeLine(route, role.companyName)}</Said>
          <Short>We look for the address while we write.</Short>
        </p>
      )}
      {others.length > 0 ? (
        // A phone keeps the person they know: the rest is offered once it is written.
        <ul
          className={styles.others}
          data-known={knownCount > 0 || undefined}
          aria-label="Other ways"
        >
          {others.map((other) => (
            <li key={other.key} data-way={other.key}>
              <Icon name={other.icon} size="sm" />
              <span>{other.text}</span>
            </li>
          ))}
        </ul>
      ) : null}
    </>
  );
  return (
    <div className={styles.column}>
      <Stack className={phone.sections}>
        <PageHeader
          isRecord
          title={`Pitch for ${role.title}`}
          subtitle={role.companyName}
          back={{ href: `/matches/${role.id}`, label: 'The job' }}
        />
        {route.kind === 'closed' ? null : usedUp}
        {route.kind === 'closed' || (usedUp && !canOwn) ? (
          <Card data-edge data-testid="start-step">
            {where}
          </Card>
        ) : (
          <StartWriting
            data-testid="start-step"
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
            isWaiting={isWaiting}
          >
            {where}
          </StartWriting>
        )}
      </Stack>
    </div>
  );
}
