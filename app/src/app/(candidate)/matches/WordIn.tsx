import type { ReactNode } from 'react';
import { Card, Said } from '@/components/ui';
import phone from '@/components/ui/phone.module.css';
import { shownName } from '@/lib/shown-name';
import { linkTo, placesOf, writeForward, type KnownPeople } from '@/modules/network';
import { AddPerson, KnownPeopleCard, wordStyles as styles } from '@/modules/network/components';
import { getConfirmedProfile } from '@/modules/profile';

/**
 * Who can put in a word at the company of a job: the people the candidate knows there, each
 * with a note to pass on, or a place to add the first one.
 */
export async function WordIn({
  userId,
  role,
  known,
}: {
  userId: number;
  role: { id: number; title: string; companyId: number; companyName: string; isOpen: boolean };
  known: KnownPeople;
}) {
  // A company that is not reviewed, or shares its name, cannot be matched to anybody.
  if (known.companyKey === null || (known.total === 0 && !role.isOpen)) return null;
  const places = placesOf(await getConfirmedProfile(userId));
  const link = linkTo(role.companyName, places);
  const add = (label: ReactNode) => (
    <AddPerson
      label={label}
      about={`at ${shownName(role.companyName)}`}
      company={role.companyName}
      at={link?.place}
      places={places}
    />
  );
  if (known.total === 0) {
    return (
      <Card className={styles.nobody} data-testid="word-in">
        <div>
          <h2>Know someone at {shownName(role.companyName)}?</h2>
          <p className={phone.wide}>
            {link
              ? `${link.kind === 'worked' ? 'You worked' : 'You studied'} here. Add someone from then, and a note they can pass on is ready.`
              : 'Add them, and a note they can pass on is ready.'}
          </p>
        </div>
        {add(
          <span>
            Add<Said> them</Said>
          </span>,
        )}
      </Card>
    );
  }
  const forward = await writeForward(userId, role.id);
  return (
    <KnownPeopleCard
      companyId={role.companyId}
      companyName={role.companyName}
      total={known.total}
      people={known.people}
      role={{ title: role.title, companyName: role.companyName, forward: forward ?? undefined }}
      add={add('Add')}
    />
  );
}
