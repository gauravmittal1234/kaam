import type { Metadata } from 'next';
import Link from 'next/link';
import { Badge, ButtonLink, Card, CardHeader, EmptyState } from '@/components/ui';
import { requirePageUser } from '@/lib/auth';
import { mapAppliedPitches } from '@/modules/hiring';
import {
  isPitchDraftingOn,
  listPitches,
  PITCH_GENERATIONS_PER_DAY,
  type PitchStatus,
  type PitchSummary,
} from '@/modules/pitch';
import { pitchStyles as styles } from '@/modules/pitch/components';
import { formatDayTime, STATUS_LABEL, STATUS_TONE } from '@/modules/pitch/format';

export const metadata: Metadata = { title: 'Pitches' };
export const dynamic = 'force-dynamic';

/** Most useful first: what is waiting on the candidate, then what is under way. */
const GROUPS: { status: PitchStatus; sent?: boolean; title: string; open: string }[] = [
  { status: 'needs_review', title: 'Needs your review', open: 'Review' },
  { status: 'drafting', title: 'Being drafted', open: 'See progress' },
  { status: 'failed', title: 'Did not finish', open: 'Open' },
  { status: 'approved', sent: false, title: 'Approved, not sent', open: 'Open' },
  { status: 'approved', sent: true, title: 'Sent', open: 'Open' },
];

export default async function PitchesPage() {
  const user = await requirePageUser('candidate');
  const [pitches, applied] = await Promise.all([
    listPitches(user.id),
    // Applied with through Rolish: the hiring team has them, though no email went out.
    mapAppliedPitches(user.id),
  ]);
  const appliedOnly = pitches.filter((pitch) => applied.has(pitch.id) && !pitch.sentAt);
  return (
    <Card>
      <CardHeader
        level={1}
        title="Pitches"
        subtitle="An email, a one-page case study and a tailored resume for one role. Nothing goes out until you approve it."
        actions={
          <ButtonLink href="/matches" variant="ghost" size="sm">
            Find a role
          </ButtonLink>
        }
      />
      {pitches.length === 0 ? (
        <EmptyState
          title="No pitches yet"
          tall
          action={
            <ButtonLink href="/matches" variant="primary">
              Go to your matches
            </ButtonLink>
          }
        >
          {isPitchDraftingOn()
            ? 'Open a role in your matches and choose “Start pitch”. A draft takes a minute or two.'
            : 'Drafting pitches is switched off right now.'}
        </EmptyState>
      ) : (
        GROUPS.map((group) => {
          const items = pitches.filter(
            (pitch) =>
              !appliedOnly.includes(pitch) &&
              pitch.status === group.status &&
              (group.sent === undefined || group.sent === (pitch.sentAt !== null)),
          );
          if (items.length === 0) return null;
          return (
            <section key={group.title} className={styles.listGroup} aria-label={group.title}>
              <h2>
                {group.title}
                <span className="num">{items.length}</span>
              </h2>
              <ul className={styles.list}>
                {items.map((pitch) => (
                  <PitchRow key={pitch.id} pitch={pitch} open={group.open} />
                ))}
              </ul>
            </section>
          );
        })
      )}
      {appliedOnly.length > 0 ? (
        <section className={styles.listGroup} aria-label="Applied through Rolish">
          <h2>
            Applied through Rolish
            <span className="num">{appliedOnly.length}</span>
          </h2>
          <ul className={styles.list}>
            {appliedOnly.map((pitch) => (
              <PitchRow
                key={pitch.id}
                pitch={pitch}
                open="Open"
                appliedAt={applied.get(pitch.id)?.at}
              />
            ))}
          </ul>
        </section>
      ) : null}
      {pitches.length > 0 ? (
        <div className={styles.section}>
          <p className={styles.small}>
            You can start up to {PITCH_GENERATIONS_PER_DAY} drafts in 24 hours.{' '}
            {pitches.some((pitch) => pitch.sentAt || applied.has(pitch.id))
              ? 'What you have sent is followed on the tracker.'
              : 'Nothing here has been sent to anyone.'}
          </p>
        </div>
      ) : null}
    </Card>
  );
}

function PitchRow({
  pitch,
  open,
  appliedAt,
}: {
  pitch: PitchSummary;
  open: string;
  appliedAt?: Date;
}) {
  return (
    <li data-testid="pitch-row">
      <div className={styles.listMain}>
        <Link href={`/pitches/${pitch.id}`}>{pitch.roleTitle}</Link>
        <p>
          {pitch.companyName} ·{' '}
          {pitch.sentAt
            ? `sent ${formatDayTime(pitch.sentAt)}`
            : appliedAt
              ? `applied ${formatDayTime(appliedAt)}`
              : pitch.approvedAt
                ? `approved ${formatDayTime(pitch.approvedAt)}`
                : `updated ${formatDayTime(pitch.updatedAt)}`}
        </p>
      </div>
      <div className={styles.listSide}>
        <Badge tone={appliedAt ? 'indigo' : STATUS_TONE[pitch.status]}>
          {pitch.sentAt ? 'Sent' : appliedAt ? 'Applied' : STATUS_LABEL[pitch.status]}
        </Badge>
        {pitch.sentAt ? (
          <ButtonLink href={`/tracker/${pitch.id}`} size="sm" variant="quiet">
            Tracker<span className="visually-hidden"> for {pitch.roleTitle}</span>
          </ButtonLink>
        ) : null}
        <ButtonLink href={`/pitches/${pitch.id}`} size="sm" variant="quiet">
          {open}
          <span className="visually-hidden"> the pitch for {pitch.roleTitle}</span>
        </ButtonLink>
      </div>
    </li>
  );
}
