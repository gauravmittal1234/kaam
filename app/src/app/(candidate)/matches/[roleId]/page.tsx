import type { Metadata } from 'next';
import { BackLink, ButtonLink, Stack, StatusPage } from '@/components/ui';
import phone from '@/components/ui/phone.module.css';
import { requirePageUser } from '@/lib/auth';
import { getSharedRole } from '@/modules/hiring';
import { getMatchOrScore } from '@/modules/matching';
import { getCatalogue } from '@/modules/job-search';
import { MatchActionsProvider } from '@/modules/matching/components';
import { getRole } from '@/modules/roles';
import { RoleDetail } from '../RoleDetail';
import { SharedRoleCard } from '../SharedRoleCard';

export const dynamic = 'force-dynamic';

type Props = { params: Promise<{ roleId: string }> };

async function idFrom(params: Props['params']): Promise<number | null> {
  const { roleId } = await params;
  const id = /^[1-9]\d{0,9}$/.test(roleId) ? Number(roleId) : null;
  return id !== null && id <= 2_147_483_647 ? id : null;
}

/** The job by its name in the tab, or that there is none. */
export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const user = await requirePageUser('candidate');
  const roleId = await idFrom(params);
  const isTheirs =
    roleId !== null &&
    ((await getCatalogue()).byId.has(roleId) || (await getMatchOrScore(user.id, roleId)) !== null);
  const role = isTheirs
    ? await getRole(roleId, user.id)
    : roleId
      ? await getSharedRole(roleId)
      : null;
  return { title: role ? role.title : 'Job not found' };
}

export default async function RolePage({ params }: Props) {
  const user = await requirePageUser('candidate');
  const roleId = await idFrom(params);
  const detail = roleId ? await RoleDetail({ userId: user.id, roleId }) : null;
  // A job they were sent the link of, before it has been compared with their profile.
  const shared = !detail && roleId ? await getSharedRole(roleId) : null;
  if (shared) return <SharedRoleCard userId={user.id} role={shared} />;
  if (!detail) {
    return (
      <StatusPage
        title="This job was not found"
        art="lost"
        action={
          <ButtonLink href="/matches" variant="primary">
            Back to jobs
          </ButtonLink>
        }
      >
        The company may have taken it down, or the link may be wrong.
      </StatusPage>
    );
  }
  return (
    <MatchActionsProvider>
      <Stack className={phone.sections}>
        <BackLink href="/matches" label="Jobs for you" />
        {detail}
      </Stack>
    </MatchActionsProvider>
  );
}
