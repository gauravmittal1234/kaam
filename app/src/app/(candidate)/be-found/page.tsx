import type { Metadata } from 'next';
import { requirePageUser } from '@/lib/auth';
import { kindText, listOwnVouches } from '@/modules/growth';
import { OwnVouches } from '@/modules/growth/components';
import { getFinding, listOwnInvitations } from '@/modules/people';
import { BeFoundView } from '@/modules/people/components';
import { SetUpLink } from '../SetUpLink';

export const metadata: Metadata = { title: 'Be found' };
export const dynamic = 'force-dynamic';

export default async function BeFoundPage() {
  const user = await requirePageUser('candidate');
  const [finding, invitations, vouches] = await Promise.all([
    getFinding(user.id),
    listOwnInvitations(user.id),
    listOwnVouches(user.id),
  ]);
  return (
    <BeFoundView
      finding={finding}
      invitations={invitations}
      vouches={
        <OwnVouches
          items={vouches.map((vouch) => ({ ...vouch, kind: kindText(vouch.kind) }))}
          isFindable={finding.isOn}
        />
      }
      setUp={<SetUpLink userId={user.id} />}
    />
  );
}
