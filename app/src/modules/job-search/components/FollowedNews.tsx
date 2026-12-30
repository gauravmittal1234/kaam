import Link from 'next/link';
import { ButtonLink, Card, CardHeader, CompanyMark, Money } from '@/components/ui';
import phone from '@/components/ui/phone.module.css';
import { shownName } from '@/lib/shown-name';
import type { CatalogueJob } from '../catalogue';
import { NO_FILTERS, toQuery } from '../filters';
import styles from './followed-news.module.css';

const SHOWN = 3;

/** On Home: jobs that came to companies they follow since they last looked. Nothing when none did. */
export function FollowedNews({
  jobs,
  logos,
}: {
  jobs: CatalogueJob[];
  logos: ReadonlyMap<number, string>;
}) {
  if (jobs.length === 0) return null;
  const companies = new Set(jobs.map((job) => job.companyId)).size;
  return (
    <Card data-edge data-testid="followed-news">
      <CardHeader
        title={
          <>
            {jobs.length} new {jobs.length === 1 ? 'job' : 'jobs'}
            <span className={phone.said}>
              {' '}
              at {companies === 1 ? 'a company' : `${companies} companies`} you follow
            </span>
          </>
        }
        actions={
          <ButtonLink
            href={`/jobs${toQuery({ ...NO_FILTERS, isFollowed: true, sort: 'newest' })}`}
            size="sm"
            variant="tonal"
          >
            See all
          </ButtonLink>
        }
      />
      <ul className={styles.jobs}>
        {jobs.slice(0, SHOWN).map((job) => (
          <li key={job.id}>
            <CompanyMark name={job.companyName} logo={logos.get(job.companyId)} />
            <div>
              <Link href={`/matches/${job.id}`}>{job.title}</Link>
              <p>{[shownName(job.companyName), ...job.cities.slice(0, 2)].join(' · ')}</p>
            </div>
            {job.pay ? (
              <b>
                <Money {...job.pay} />
              </b>
            ) : null}
          </li>
        ))}
      </ul>
    </Card>
  );
}
