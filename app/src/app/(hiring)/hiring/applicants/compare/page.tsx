import type { Metadata } from 'next';
import { ButtonLink, StatusPage } from '@/components/ui';
import {
  comparedFrom,
  getComparison,
  getHiringAccount,
  getHiringPageActor,
} from '@/modules/hiring';
import { CompanyOnHold, CompareView, VerifyFirst } from '@/modules/hiring/components';

export const metadata: Metadata = { title: 'Compare applicants' };
export const dynamic = 'force-dynamic';

export default async function ComparePage({
  searchParams,
}: {
  searchParams: Promise<{ with?: string | string[] }>;
}) {
  const { user, actor, isOnHold, isDeclined } = await getHiringPageActor();
  if (!actor) return <VerifyFirst title="Applicants" account={await getHiringAccount(user)} />;
  if (isOnHold) return <CompanyOnHold title="Applicants" isDeclined={isDeclined} />;
  const { with: raw } = await searchParams;
  // Whoever is not the caller's own applicant is left out, whatever the address says.
  const comparison = await getComparison(actor, comparedFrom(Array.isArray(raw) ? raw[0] : raw));
  if (!comparison) {
    return (
      <StatusPage
        title="Pick at least two people"
        action={
          <ButtonLink href="/hiring/applicants" variant="primary">
            Go to applicants
          </ButtonLink>
        }
      >
        Two to four people who applied for the same role can stand side by side.
      </StatusPage>
    );
  }
  return <CompareView comparison={comparison} />;
}
