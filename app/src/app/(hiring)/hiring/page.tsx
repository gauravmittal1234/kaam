import type { Metadata } from 'next';
import { Stack } from '@/components/ui';
import {
  getApplication,
  getHiringAccount,
  getHiringHome,
  getHiringPageActor,
  listArrivals,
} from '@/modules/hiring';
import { getHiringGuide, isFinished } from '@/modules/guide';
import { PathFinished, PathLine, PathSteps, PathView, TourPlace } from '@/modules/guide/components';
import {
  CompanyOnHold,
  HiringHomeView,
  SampleCard,
  VerifyFirst,
} from '@/modules/hiring/components';
import { listUpcomingForCompany } from '@/modules/interviews';
import { UpcomingInterviewsCard } from '@/modules/interviews/components';
import { hiringPanels, linkOfHiringStep } from './path-panels';

export const metadata: Metadata = { title: 'Hiring' };
export const dynamic = 'force-dynamic';

const READ_HERE = 5;

export default async function HiringHomePage() {
  const { user, actor, isOnHold, isDeclined } = await getHiringPageActor();
  if (!actor) {
    const [account, guide] = await Promise.all([
      getHiringAccount(user),
      getHiringGuide(user.id, null),
    ]);
    return (
      <VerifyFirst
        title="Hiring"
        account={account}
        steps={
          guide ? <PathSteps steps={guide.path.steps} openId={guide.path.openId} /> : undefined
        }
      >
        <TourPlace />
      </VerifyFirst>
    );
  }
  if (isOnHold) return <CompanyOnHold title="Hiring" isDeclined={isDeclined} />;
  // A hiring member only ever sees their own company.
  const now = new Date();
  const [account, home, interviews, arrivals, guide] = await Promise.all([
    getHiringAccount(user),
    getHiringHome(actor),
    listUpcomingForCompany(actor),
    listArrivals(actor, { now }),
    getHiringGuide(user.id, actor),
  ]);
  // The new applicants at the front of the line, to read and decide on without leaving.
  const applications = await Promise.all(
    home.attention
      .filter((item) => item.kind === 'new_application')
      .slice(0, READ_HERE)
      .map((item) => getApplication(actor, item.applicationId, {}, { now })),
  );
  const isLine = home.attention.length > 0;
  const openRole =
    home.roles.find((role) => role.isOpen && role.isEditable) ??
    home.roles.find((role) => role.isOpen) ??
    home.roles[0];
  return (
    <HiringHomeView
      account={account}
      person={user.id}
      home={home}
      applications={applications.filter((item) => item !== null)}
      arrivals={arrivals}
      now={now}
      aside={<UpcomingInterviewsCard interviews={interviews} />}
      guide={
        guide
          ? {
              place: isFinished(guide.path) ? 'done' : isLine ? 'line' : 'open',
              content: isFinished(guide.path) ? (
                <PathFinished>From now on, whoever waits for you shows up here first.</PathFinished>
              ) : isLine ? (
                <PathLine path={guide.path} next={linkOfHiringStep(guide.path)} />
              ) : (
                <Stack>
                  <PathView
                    path={guide.path}
                    panels={hiringPanels({
                      facts: guide.facts,
                      name: account.displayName ?? user.email,
                      person: user.id,
                      roleHref: openRole ? `/hiring/roles/${openRole.roleId}` : '/hiring/roles',
                    })}
                    canHide
                  />
                  {/* Until somebody applies: what an application is, to open and read meanwhile. */}
                  {home.roles.every((role) => role.total === 0) ? <SampleCard /> : null}
                </Stack>
              ),
            }
          : undefined
      }
    />
  );
}
