import { headers } from 'next/headers';
import { redirect } from 'next/navigation';
import { getCurrentUser, homePathFor, readCameBy, setCameBy, sharedJobPath } from '@/lib/auth';
import { countShareVisit, openRoleShare, recordShareArrival } from '@/modules/growth';

export const dynamic = 'force-dynamic';

/**
 * A team member's link to a role. It counts one visit for each browser, a time and nothing else,
 * keeps the code until they sign in, and goes on to the job itself. A role that is closed, a
 * company on hold and a code nobody made all lead to a page that says so.
 */
export async function GET(_request: Request, { params }: { params: Promise<{ code: string }> }) {
  const { code } = await params;
  const share = await openRoleShare(code);
  // A route has no page of its own to say so on.
  if (!share) redirect(`/j/${encodeURIComponent(code.slice(0, 40))}/closed`);
  const user = await getCurrentUser();
  const isTeam = user?.kind === 'hiring';
  if (!isTeam && (await readCameBy()).share !== code) {
    await countShareVisit(share.shareId, { userAgent: (await headers()).get('user-agent') });
  }
  if (user?.kind === 'candidate') await recordShareArrival(user.id, code);
  if (!isTeam) await setCameBy('share', code);
  // The team is shown its own page of the role. Anybody else who hires has no page for it.
  if (isTeam) {
    const isTheirs = user.isWorkEmailVerified && user.companyId === share.companyId;
    redirect(isTheirs ? `/hiring/roles/${share.roleId}` : homePathFor('hiring'));
  }
  redirect(sharedJobPath(share.roleId));
}
