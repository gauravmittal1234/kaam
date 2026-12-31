import { ButtonLink, Card, CardHeader } from '@/components/ui';
import phone from '@/components/ui/phone.module.css';
import type { CatalogueJob } from '../catalogue';
import { NO_FILTERS, toQuery } from '../filters';
import { JobRow, type OwnVerdict } from './JobRow';
import styles from './followed-news.module.css';

/** How many of them Home has room for. */
export const FOLLOWED_SHOWN = 3;

/** On Home: jobs that came to companies they follow since they last looked. Nothing when none did. */
export function FollowedNews({
  jobs,
  logos,
  verdicts,
  now,
}: {
  jobs: CatalogueJob[];
  logos: ReadonlyMap<number, string>;
  verdicts: ReadonlyMap<number, OwnVerdict>;
  now: Date;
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
        {jobs.slice(0, FOLLOWED_SHOWN).map((job) => (
          <JobRow
            key={job.id}
            job={job}
            verdict={verdicts.get(job.id) ?? null}
            now={now}
            logo={logos.get(job.companyId)}
            look="row"
            level={3}
            isBrief
          />
        ))}
      </ul>
    </Card>
  );
}
