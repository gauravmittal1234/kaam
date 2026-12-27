import type { Metadata } from 'next';
import Link from 'next/link';
import { ButtonLink, Card, CardBody, CardHeader, EmptyState } from '@/components/ui';
import { requirePageUser } from '@/lib/auth';
import { getMatchReadiness, listMatches } from '@/modules/matching';
import { matchStyles as styles, Score } from '@/modules/matching/components';
import { whereText } from '@/modules/matching/format';
import { getAttention, getFunnel } from '@/modules/outreach';
import { Funnel } from '@/modules/outreach/components';
import { plural } from '@/modules/outreach/format';
import { isPrepOn, listPreps } from '@/modules/prep';
import { PrepList } from '@/modules/prep/components';
import { getConfirmedProfile, getOnboardingState, getPreferences } from '@/modules/profile';

export const metadata: Metadata = { title: 'Home' };
export const dynamic = 'force-dynamic';

export default async function CandidateHomePage() {
  const user = await requirePageUser('candidate');
  const [profile, preferences, onboarding] = await Promise.all([
    getConfirmedProfile(user.id),
    getPreferences(user.id),
    getOnboardingState(user.id),
  ]);

  if (!profile) {
    return (
      <Card>
        <CardHeader level={1} title="Home" />
        <EmptyState
          title="Your profile isn't set up yet"
          tall
          action={
            <ButtonLink href="/onboarding" variant="primary">
              {onboarding.stage === 'start' ? 'Set up your profile' : 'Continue setting up'}
            </ButtonLink>
          }
        >
          Start with your resume. We read it into a profile, and you check every line before
          anything is used.
        </EmptyState>
      </Card>
    );
  }

  const firstName = profile.fullName.split(' ')[0];
  if (!preferences.isSaved) {
    return (
      <Card>
        <CardHeader level={1} title={`Welcome, ${firstName}`} />
        <CardBody>
          <EmptyState
            title="One step left: say what you want"
            tall
            action={
              <ButtonLink href="/preferences" variant="primary">
                Set your preferences
              </ButtonLink>
            }
          >
            Your profile is confirmed. Add the roles, places and pay you would consider.
          </EmptyState>
        </CardBody>
      </Card>
    );
  }

  const readiness = await getMatchReadiness(user.id);
  const matches = readiness.status === 'ready' ? await listMatches(user.id, {}) : null;
  const [{ funnel, total }, waiting, preps] = await Promise.all([
    getFunnel(user.id),
    getAttention(user.id),
    listPreps(user.id),
  ]);
  const waitingText = [
    waiting.unreadReplies > 0
      ? `${plural(waiting.unreadReplies, 'new reply', 'new replies')}`
      : null,
    waiting.draftsToApprove > 0
      ? `${plural(waiting.draftsToApprove, 'follow-up draft')} to approve`
      : null,
  ].filter(Boolean);
  return (
    <div className={styles.stack}>
      <Card>
        <CardHeader
          level={1}
          title={`Welcome, ${firstName}`}
          subtitle="Your profile and preferences are set."
        />
      </Card>
      <Card>
        <CardHeader
          title="Matches"
          subtitle={
            matches
              ? `${matches.counts.fits.toLocaleString('en-IN')} open ${matches.counts.fits === 1 ? 'role fits' : 'roles fit'} your preferences${matches.counts.saved ? ` · ${matches.counts.saved} saved` : ''}`
              : undefined
          }
          actions={
            matches ? (
              <ButtonLink href="/matches" variant="primary" size="sm">
                See all matches
              </ButtonLink>
            ) : undefined
          }
        />
        {!matches ? (
          <EmptyState
            title={
              readiness.status === 'no_sync'
                ? 'No roles have been read yet'
                : 'Working out your matches'
            }
            action={
              <ButtonLink href="/matches" variant="quiet">
                Open matches
              </ButtonLink>
            }
          >
            {readiness.status === 'no_sync'
              ? 'Roles come from companies’ public job boards. None has been read so far.'
              : 'Open roles are being compared with your profile. This usually takes under a minute.'}
          </EmptyState>
        ) : matches.items.length === 0 ? (
          <EmptyState
            title="No open role fits your preferences right now"
            action={
              <ButtonLink href="/matches?view=outside" variant="quiet">
                See roles outside your preferences
              </ButtonLink>
            }
          >
            {matches.counts.outside.toLocaleString('en-IN')} open roles miss something you asked
            for. They are not hidden.
          </EmptyState>
        ) : (
          <ol className={styles.homeList} aria-label="Your best matches">
            {matches.items.slice(0, 3).map((item) => (
              <li key={item.roleId}>
                <div>
                  <Link href={`/matches/${item.roleId}`}>{item.title}</Link>
                  <p className={styles.small}>
                    {item.companyName} · {whereText(item.cities, item.remote)}
                  </p>
                </div>
                <Score score={item.score} />
              </li>
            ))}
          </ol>
        )}
      </Card>
      {preps.length > 0 || isPrepOn() ? (
        <Card data-testid="home-prep">
          <CardHeader
            title="Interview prep"
            subtitle="The company researched with its sources, the questions to expect from your CV, and what to ask back."
            actions={
              <ButtonLink href={isPrepOn() ? '/prep/new' : '/prep'} size="sm" variant="outline">
                {isPrepOn() ? 'Prepare for an interview' : 'Open'}
              </ButtonLink>
            }
          />
          {preps.length > 0 ? <PrepList preps={preps.slice(0, 2)} /> : null}
        </Card>
      ) : null}
      <Card data-testid="home-funnel">
        <CardHeader
          title="Your pitches"
          subtitle={
            total === 0
              ? undefined
              : waitingText.length > 0
                ? `Waiting for you: ${waitingText.join(' · ')}`
                : 'Counts of your own pitches, by the stage each is in now.'
          }
          actions={
            total > 0 ? (
              <ButtonLink
                href={waiting.unreadReplies > 0 ? '/messages' : '/tracker'}
                variant="primary"
                size="sm"
              >
                {waiting.unreadReplies > 0 ? 'Read replies' : 'Open the tracker'}
              </ButtonLink>
            ) : undefined
          }
        />
        {total === 0 ? (
          <EmptyState
            title="No pitches yet"
            action={
              <ButtonLink href="/matches" variant="quiet">
                Pick a role to pitch for
              </ButtonLink>
            }
          >
            When you start, approve and send a pitch, you will see here how many are drafted, sent
            and replied to.
          </EmptyState>
        ) : (
          <Funnel funnel={funnel} />
        )}
      </Card>
      <Card>
        <CardHeader
          title="Use Rolish from your own AI assistant"
          subtitle="Ask Claude, ChatGPT or Codex about your matches and pitches in plain words. It can read and draft. It can never send."
          actions={
            <ButtonLink href="/connect-ai" variant="quiet" size="sm">
              Connect your AI
            </ButtonLink>
          }
        />
      </Card>
    </div>
  );
}
