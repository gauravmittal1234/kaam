import Link from 'next/link';
import { Fit, JobCard } from '@/components/job-card';
import { Card, CardHeader } from '@/components/ui';
import { getCompanyLogos } from '@/modules/companies';
import { whereText } from '@/modules/matching/format';
import { ReasonList } from '@/modules/matching/components';
import { getPicksChoice, getTodaysPicks } from '../index';
import { MorningAsk } from './MorningAsk';
import styles from './picks.module.css';

/**
 * The top of Jobs: the jobs of this morning's email, or once, the question whether they want
 * one. Nothing at all otherwise. It loads what it needs, so the page only has to place it.
 * `isHintUp`: a tip is about to open on this page. The question waits for another visit.
 */
export async function TodaysPicks({
  userId,
  isHintUp,
}: {
  userId: number;
  isHintUp: () => Promise<boolean>;
}) {
  const { isOn, isAnswered } = await getPicksChoice(userId);
  if (!isAnswered) return (await isHintUp()) ? null : <MorningAsk />;
  const picks = isOn ? await getTodaysPicks(userId) : [];
  if (picks.length === 0) return null;
  const logos = await getCompanyLogos(picks.map(({ item }) => item.companyId));
  return (
    <Card data-testid="todays-picks">
      <CardHeader title="Today’s picks" subtitle="New, and a good fit for what you asked for." />
      <ol className={styles.list}>
        {picks.map(({ item, reason }) => (
          <JobCard
            key={item.roleId}
            look="row"
            level={3}
            company={item.companyName}
            logo={logos.get(item.companyId)}
            title={<Link href={`/matches/${item.roleId}`}>{item.title}</Link>}
            place={whereText(item.cities, item.remote)}
            fit={item.isOutsidePreferences ? null : <Fit score={item.score} />}
            reasons={[
              <ReasonList
                key="why"
                isBrief
                reasons={[{ kind: 'fit', dimension: 'skills', text: reason }]}
              />,
            ]}
          />
        ))}
      </ol>
    </Card>
  );
}
