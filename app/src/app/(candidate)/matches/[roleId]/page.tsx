import type { Metadata } from 'next';
import { BackLink, ButtonLink, Card, CardHeader, EmptyState, Stack } from '@/components/ui';
import { requirePageUser } from '@/lib/auth';
import { MatchActionsProvider } from '@/modules/matching/components';
import { RoleDetail } from '../RoleDetail';

export const metadata: Metadata = { title: 'Role' };
export const dynamic = 'force-dynamic';

export default async function RolePage({ params }: { params: Promise<{ roleId: string }> }) {
  const user = await requirePageUser('candidate');
  const { roleId: rawId } = await params;
  const roleId = /^[1-9]\d{0,9}$/.test(rawId) ? Number(rawId) : null;
  const detail =
    roleId && roleId <= 2_147_483_647 ? await RoleDetail({ userId: user.id, roleId }) : null;
  if (!detail) {
    return (
      <Card>
        <CardHeader level={1} title="Role" />
        <EmptyState
          art="nothing"
          title="This role isn't in your matches"
          tall
          action={
            <ButtonLink href="/matches" variant="primary">
              Back to jobs
            </ButtonLink>
          }
        >
          It may have been taken down by the company, or the link may be wrong.
        </EmptyState>
      </Card>
    );
  }
  return (
    <MatchActionsProvider>
      <Stack>
        <BackLink href="/matches" label="All jobs" />
        {detail}
      </Stack>
    </MatchActionsProvider>
  );
}
