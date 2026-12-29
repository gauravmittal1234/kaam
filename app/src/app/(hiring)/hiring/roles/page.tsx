import type { Metadata } from 'next';
import {
  getHiringAccount,
  getHiringPageActor,
  listArrivals,
  listCompanyRoles,
} from '@/modules/hiring';
import { CompanyOnHold, RolesView, VerifyFirst } from '@/modules/hiring/components';

export const metadata: Metadata = { title: 'Roles' };
export const dynamic = 'force-dynamic';

export default async function HiringRolesPage() {
  const { user, actor, isOnHold, isDeclined } = await getHiringPageActor();
  if (!actor) return <VerifyFirst title="Roles" account={await getHiringAccount(user)} />;
  if (isOnHold) return <CompanyOnHold title="Roles" isDeclined={isDeclined} />;
  const now = new Date();
  const [roles, arrivals, account] = await Promise.all([
    listCompanyRoles(actor),
    listArrivals(actor, { now }),
    getHiringAccount(user),
  ]);
  return (
    <RolesView
      roles={roles}
      arrivals={arrivals}
      now={now}
      person={user.id}
      isInReview={!account.company?.isReviewed}
    />
  );
}
