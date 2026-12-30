import type { ReactNode } from 'react';
import { ButtonLink, Card } from '@/components/ui';
import phone from '@/components/ui/phone.module.css';
import { getCompanyLogos } from '@/modules/companies';
import { listMatches, type MatchListItem } from '@/modules/matching';
import {
  jobStyles as styles,
  MatchRow,
  matchStyles,
  WidenButton,
} from '@/modules/matching/components';
import { listAppliedRoleIds } from '@/modules/outreach';
import { INDIA_CITIES } from '@/modules/roles';
import { widenAction } from './matches/widen';

const SHOWN = 3;
export const CLOSE_JOBS_HREF = '/matches?view=outside';

/**
 * Nothing fits what they asked for: the jobs that come nearest, what each one misses, and one
 * press to add the city where the city is all that is missing. The same on Home and on Jobs.
 */
export async function CloseJobs({
  userId,
  now,
  isMain,
}: {
  userId: number;
  now: Date;
  /** Its button is the main step on the page. */
  isMain: boolean;
}) {
  const leaveOut = await listAppliedRoleIds(userId);
  const { items, total } = await listMatches(userId, { view: 'outside' }, { now, leaveOut });
  // Best score first already; one thing missing is nearer than two.
  const nearest = [...items].sort((a, b) => a.misses.length - b.misses.length).slice(0, SHOWN);
  const logos = await getCompanyLogos(nearest.map((item) => item.companyId));
  return (
    <Card className={styles.close} data-edge data-testid="close-jobs">
      <header>
        <h2>
          No <span className={phone.wide}>open </span>role fits
          <span className={phone.wide}> your preferences right now</span>
        </h2>
        <p className={phone.wide}>
          {total === 1
            ? 'One open role misses'
            : `${total.toLocaleString('en-IN')} open roles miss`}{' '}
          something you asked for.{' '}
          {nearest.length < total ? `These ${nearest.length} come closest.` : null}
        </p>
      </header>
      <ol className={matchStyles.cards} aria-label="The closest jobs">
        {nearest.map((item) => (
          <MatchRow
            key={item.roleId}
            brief
            item={item}
            now={now}
            logo={logos.get(item.companyId)}
            action={addPlace(item)}
          />
        ))}
      </ol>
      <div className={styles.closeWays}>
        <ButtonLink href={CLOSE_JOBS_HREF} variant={isMain ? 'primary' : 'outline'}>
          See what they miss
        </ButtonLink>
        <ButtonLink href="/preferences" variant="ghost">
          Edit preferences
        </ButtonLink>
      </div>
    </Card>
  );
}

/** Only where the place is the one thing in the way: then adding it brings the job in. */
function addPlace({ misses, cities, remote }: MatchListItem): ReactNode {
  if (misses.length !== 1 || misses[0] !== 'location') return null;
  const city = cities.find((each) => INDIA_CITIES.includes(each));
  if (city) {
    return (
      <WidenButton
        label={`Add ${city}`}
        done={`${city} added to your places. Matches are being worked out again.`}
        widen={widenAction.bind(null, { city })}
      />
    );
  }
  return remote === 'india' ? (
    <WidenButton
      label="Add remote work"
      done="Remote work added. Matches are being worked out again."
      widen={widenAction.bind(null, { remote: true })}
    />
  ) : null;
}
