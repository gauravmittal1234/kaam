import Link from 'next/link';
import type { ReactNode } from 'react';
import { Fit, JobCard } from '@/components/job-card';
import { Badge } from '@/components/ui';
import { workNote } from '@/lib/engagement';
import { topReasons, type MatchReason, type MatchState } from '@/modules/matching';
import { PickLink } from '@/modules/matching/components/PickLink';
import { ReasonList } from '@/modules/matching/components/Reasons';
import { SaveButton } from '@/modules/matching/components/MatchActions';
import { fewDetails, isOldPosting, postedShort } from '@/modules/matching/format';
import type { CatalogueJob } from '../catalogue';
import { placeOf } from '../mail';
import styles from './jobs.module.css';

export interface OwnVerdict {
  score: number;
  isOutside: boolean;
  reasons: MatchReason[];
  state: MatchState;
}

/** One of all the open jobs, as the card every list of jobs uses, with the fit where it is known. */
export function JobRow({
  job,
  verdict,
  now,
  logo,
  pane,
  look = 'card',
  level = 2,
  flag,
  isNew,
  isBrief,
}: {
  job: CatalogueJob;
  /** Null: no confirmed profile to compare with. */
  verdict: OwnVerdict | null;
  now: Date;
  logo?: string | null;
  pane?: { href: string; isPicked: boolean };
  look?: 'card' | 'row';
  level?: 2 | 3;
  /** Where their own pitch for it stands. */
  flag?: ReactNode;
  /** It came since they last looked. */
  isNew?: boolean;
  /** One of a few on Home: the pay or one reason, and nothing about the company. */
  isBrief?: boolean;
}) {
  const href = `/matches/${job.id}`;
  const postedAt = job.postedAt === null ? null : new Date(job.postedAt);
  const isOld = isOldPosting(postedAt, now);
  const reasons = verdict ? topReasons(verdict.reasons, verdict.isOutside).slice(0, 1) : [];
  const about = [job.fundingStage, job.sizeBand && `${job.sizeBand} people`]
    .filter(Boolean)
    .join(' · ');
  return (
    <JobCard
      look={look}
      level={level}
      company={job.companyName}
      companyNote={job.unreviewedDomain ? `(${job.unreviewedDomain})` : null}
      logo={logo}
      data-testid="job-row"
      opensBeside={Boolean(pane)}
      isPicked={pane?.isPicked}
      title={
        pane ? (
          <PickLink href={href} paneHref={pane.href} isPicked={pane.isPicked}>
            {job.title}
          </PickLink>
        ) : (
          <Link href={href}>{job.title}</Link>
        )
      }
      place={placeOf(job)}
      kind={workNote(job)}
      detail={`${isNew ? 'New, posted ' : ''}${isNew ? postedShort(postedAt, now)?.toLowerCase() : (postedShort(postedAt, now) ?? 'No date given')}${isOld ? ', may be filled' : ''}`}
      hasLongDetail={isOld || Boolean(isNew)}
      pay={job.pay}
      fit={
        verdict && !verdict.isOutside ? (
          <Fit
            score={verdict.score}
            isThin={fewDetails({ pay: job.pay, reasons: verdict.reasons }) !== null}
          />
        ) : null
      }
      reasons={(isBrief && job.pay ? [] : reasons).map((reason) => (
        <ReasonList key={reason.text} reasons={[reason]} isBrief />
      ))}
      status={
        job.mayBeWrittenTo ? (
          (flag ??
          (about && !isBrief ? (
            <span className={styles.about} data-quiet>
              {about}
            </span>
          ) : null))
        ) : (
          <Badge tone="amber">Company not reviewed</Badge>
        )
      }
      actions={
        verdict && look === 'card' ? (
          <SaveButton roleId={job.id} title={job.title} state={verdict.state} iconOnly />
        ) : undefined
      }
    />
  );
}
