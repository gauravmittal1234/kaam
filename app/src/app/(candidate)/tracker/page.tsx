import type { Metadata } from 'next';
import Link from 'next/link';
import {
  Badge,
  Button,
  ButtonLink,
  Card,
  CardHeader,
  EmptyState,
  SelectField,
} from '@/components/ui';
import { requirePageUser } from '@/lib/auth';
import {
  listTracker,
  STAGE_LABEL,
  TRACKER_STAGES,
  type TrackerItem,
  type TrackerStage,
} from '@/modules/outreach';
import { Funnel, outreachStyles as styles } from '@/modules/outreach/components';
import { formatDay, plural, STAGE_TONE } from '@/modules/outreach/format';

export const metadata: Metadata = { title: 'Tracker' };
export const dynamic = 'force-dynamic';

const one = (value: string | string[] | undefined) => (Array.isArray(value) ? value[0] : value);

export default async function TrackerPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const user = await requirePageUser('candidate');
  const params = await searchParams;
  const rawStage = one(params.stage);
  const rawCompany = one(params.company);
  const stage = (TRACKER_STAGES as readonly string[]).includes(rawStage ?? '')
    ? (rawStage as TrackerStage)
    : null;
  const companyId = rawCompany && /^[1-9]\d{0,9}$/.test(rawCompany) ? Number(rawCompany) : null;
  const tracker = await listTracker(user.id, { stage, companyId });
  const filtered = stage !== null || companyId !== null;

  return (
    <Card>
      <CardHeader
        level={1}
        title="Tracker"
        subtitle="Every pitch and where it stands. “Sent” and “Replied” are set for you, and so are interviews and offers made on Rolish."
        actions={
          <>
            <ButtonLink href="/offers" size="sm">
              Interviews and offers
            </ButtonLink>
            <ButtonLink href="/prep" size="sm">
              Interview prep
            </ButtonLink>
            <ButtonLink href="/notetaker" size="sm" variant="quiet">
              Interview notes
            </ButtonLink>
          </>
        }
      />
      {tracker.total === 0 ? (
        <EmptyState
          title="Nothing to track yet"
          tall
          action={
            <ButtonLink href="/matches" variant="primary">
              Go to your matches
            </ButtonLink>
          }
        >
          Start a pitch for a role in your matches. Once you approve and send it, its replies,
          follow-ups and page views appear here.
        </EmptyState>
      ) : (
        <>
          <Funnel funnel={tracker.funnel} current={stage} />
          <form className={styles.filters} method="get" action="/tracker" aria-label="Filter">
            <SelectField name="stage" label="Stage" defaultValue={stage ?? ''}>
              <option value="">All stages</option>
              {TRACKER_STAGES.map((item) => (
                <option key={item} value={item}>
                  {STAGE_LABEL[item]}
                </option>
              ))}
            </SelectField>
            <SelectField name="company" label="Company" defaultValue={companyId ?? ''}>
              <option value="">All companies</option>
              {tracker.companies.map((company) => (
                <option key={company.id} value={company.id}>
                  {company.name}
                </option>
              ))}
            </SelectField>
            <Button type="submit" size="sm">
              Apply
            </Button>
            {filtered ? (
              <ButtonLink href="/tracker" size="sm" variant="ghost">
                Clear
              </ButtonLink>
            ) : null}
          </form>
          {tracker.items.length === 0 ? (
            <EmptyState
              title="No pitch matches these filters"
              action={
                <ButtonLink href="/tracker" variant="quiet">
                  Show all {plural(tracker.total, 'pitch', 'pitches')}
                </ButtonLink>
              }
            >
              {stage ? `Nothing is at “${STAGE_LABEL[stage]}” right now.` : 'Try another company.'}
            </EmptyState>
          ) : (
            <ul className={styles.list} aria-label="Pitches">
              {tracker.items.map((item) => (
                <Row key={item.pitchId} item={item} />
              ))}
            </ul>
          )}
          {tracker.funnel.sent + tracker.funnel.replied === 0 && !filtered ? (
            <div className={styles.section}>
              <p className={styles.small}>
                Nothing has been sent yet. Open an approved pitch and press Send, or review a draft
                and approve it first.
              </p>
            </div>
          ) : null}
        </>
      )}
    </Card>
  );
}

function Row({ item }: { item: TrackerItem }) {
  const facts = [
    item.sentAt ? `sent ${formatDay(item.sentAt)}` : null,
    item.appliedAt ? `applied through Rolish ${formatDay(item.appliedAt)}` : null,
    item.replyCount > 0 ? plural(item.replyCount, 'reply', 'replies') : null,
    item.viewCount > 0 ? plural(item.viewCount, 'page view') : null,
    item.draftsToApprove > 0
      ? `${plural(item.draftsToApprove, 'follow-up draft')} to approve`
      : item.openFollowUps > 0
        ? `${plural(item.openFollowUps, 'follow-up')} planned`
        : null,
  ].filter(Boolean);
  const href =
    item.sentAt || item.appliedAt ? `/tracker/${item.pitchId}` : `/pitches/${item.pitchId}`;
  return (
    <li data-testid="tracker-row" data-stage={item.stage}>
      <div className={styles.listMain}>
        <Link href={`/tracker/${item.pitchId}`}>{item.roleTitle}</Link>
        <p>
          {item.companyName}
          {facts.length > 0 ? ` · ${facts.join(' · ')}` : ''}
        </p>
      </div>
      <div className={styles.listSide}>
        <Badge tone={STAGE_TONE[item.stage]}>{STAGE_LABEL[item.stage]}</Badge>
        <ButtonLink href={href} size="sm" variant="quiet">
          {item.stage === 'drafted' ? 'Review' : item.stage === 'approved' ? 'Send' : 'Open'}
          <span className="visually-hidden"> the pitch for {item.roleTitle}</span>
        </ButtonLink>
      </div>
    </li>
  );
}
