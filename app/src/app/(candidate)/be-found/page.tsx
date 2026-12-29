import type { Metadata } from 'next';
import { requirePageUser } from '@/lib/auth';
import { getFinding, listOwnInvitations } from '@/modules/people';
import { BeFoundView } from '@/modules/people/components';
import { SetUpLink } from '../SetUpLink';

export const metadata: Metadata = { title: 'Be found' };
export const dynamic = 'force-dynamic';

export default async function BeFoundPage() {
  const user = await requirePageUser('candidate');
  const [finding, invitations] = await Promise.all([
    getFinding(user.id),
    listOwnInvitations(user.id),
  ]);
  return (
    <BeFoundView
      finding={finding}
      invitations={invitations}
      setUp={<SetUpLink userId={user.id} />}
    />
  );
}
