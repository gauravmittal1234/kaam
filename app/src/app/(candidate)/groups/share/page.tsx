import type { Metadata } from 'next';
import { BackLink, ButtonLink, Card, EmptyState, Stack } from '@/components/ui';
import { requirePageUser } from '@/lib/auth';
import { getCompanyLogos } from '@/modules/companies';
import { getGroupProfile, listMyGroups } from '@/modules/groups';
import { groupStyles as styles, ShareRole } from '@/modules/groups/components';
import { getMatchForRole } from '@/modules/matching';
import { getRole } from '@/modules/roles';

export const metadata: Metadata = {
  title: 'Share a role',
  robots: { index: false, follow: false },
};
export const dynamic = 'force-dynamic';

/**
 * Share one role from the caller's own matches into one of their groups. Only the role's
 * id travels in the address. What is posted is a link to the role: nothing about the
 * sharer's fit, pay, pitches, messages or connections can be attached.
 */
export default async function ShareRolePage({
  searchParams,
}: {
  searchParams: Promise<{ roleId?: string | string[] }>;
}) {
  const user = await requirePageUser('candidate');
  const raw = (await searchParams).roleId;
  const roleId = typeof raw === 'string' && /^[1-9]\d{0,9}$/.test(raw) ? Number(raw) : null;
  const usable = roleId !== null && roleId <= 2_147_483_647;
  const role = usable && (await getMatchForRole(user.id, roleId)) ? await getRole(roleId) : null;
  const logo = role ? (await getCompanyLogos([role.companyId])).get(role.companyId) : null;
  const groups = role ? await listMyGroups(user.id) : [];
  const isReady = role !== null && groups.length > 0;
  const you = isReady ? (await getGroupProfile(user.id)).displayName : '';
  return (
    <Stack className={isReady ? styles.shareWide : styles.narrow}>
      <BackLink
        href={role ? `/matches/${role.id}` : '/matches'}
        label={role ? 'Back to the job' : 'Jobs'}
      />
      <Card className={styles.shareSheet}>
        <header>
          <h1>Share this job</h1>
          <p>Members see your display name and the job. Your match stays private.</p>
        </header>
        {!role ? (
          <EmptyState
            icon="briefcase"
            title="Choose a role from your matches"
            tall
            action={
              <ButtonLink href="/matches" variant="primary">
                Go to Jobs
              </ButtonLink>
            }
          >
            Open a role and choose “Share in a group”.
          </EmptyState>
        ) : groups.length === 0 ? (
          <EmptyState
            icon="people"
            title="Join a group first"
            tall
            action={
              <ButtonLink href="/groups/browse" variant="primary">
                Find open groups
              </ButtonLink>
            }
          >
            You are not in any group yet.
          </EmptyState>
        ) : (
          <ShareRole
            role={{
              roleId: role.id,
              title: role.title,
              companyName: role.companyName,
              logo,
              place: role.locations[0]?.indiaCity ?? role.locations[0]?.name ?? null,
              pay: role.pay,
            }}
            you={you}
            groups={groups.map(({ groupId, name, topics, memberCount }) => ({
              groupId,
              name,
              topics,
              memberCount,
            }))}
          />
        )}
      </Card>
    </Stack>
  );
}
