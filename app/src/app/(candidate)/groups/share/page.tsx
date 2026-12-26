import type { Metadata } from 'next';
import { ButtonLink, Card, CardHeader, EmptyState } from '@/components/ui';
import { requirePageUser } from '@/lib/auth';
import { listMyGroups } from '@/modules/groups';
import { groupStyles as styles } from '@/modules/groups/components';
import { ShareRole } from '@/modules/groups/components/ShareRole';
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
  const groups = role ? await listMyGroups(user.id) : [];
  return (
    <div className={styles.stack}>
      <Card>
        <CardHeader
          level={1}
          title="Share a role in a group"
          subtitle="Members get a link to the role. Nothing about you or your match is shared with it."
          actions={
            <ButtonLink href={role ? `/matches/${role.id}` : '/matches'} variant="quiet" size="sm">
              Back
            </ButtonLink>
          }
        />
        {!role ? (
          <EmptyState
            title="Choose a role from your matches"
            headingLevel={2}
            action={
              <ButtonLink href="/matches" variant="outline">
                Go to Matches
              </ButtonLink>
            }
          >
            Open a role and choose “Share in a group”.
          </EmptyState>
        ) : groups.length === 0 ? (
          <EmptyState
            title="Join a group first"
            headingLevel={2}
            action={
              <ButtonLink href="/groups" variant="outline">
                Go to Groups
              </ButtonLink>
            }
          >
            You are not in any group yet.
          </EmptyState>
        ) : (
          <div className={styles.section}>
            <ShareRole
              role={{ roleId: role.id, title: role.title, companyName: role.companyName }}
              groups={groups.map((group) => ({ groupId: group.groupId, name: group.name }))}
            />
          </div>
        )}
      </Card>
    </div>
  );
}
