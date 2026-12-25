import type { Metadata } from 'next';
import { Card, CardHeader, EmptyState } from '@/components/ui';
import { requirePageUser } from '@/lib/auth';
import { getCompanyById } from '@/modules/accounts';

export const metadata: Metadata = { title: 'Hiring' };

export default async function HiringHomePage() {
  const user = await requirePageUser('hiring');
  // A hiring member only ever sees their own company.
  const company = user.companyId ? await getCompanyById(user.companyId) : null;
  return (
    <Card>
      <CardHeader level={1} title={company ? company.name : 'Hiring'} />
      {company ? (
        <EmptyState title="No roles posted yet" tall>
          Posting a role is not part of this build yet. When it is, your roles and the people who
          pitch for them will appear here.
        </EmptyState>
      ) : (
        <EmptyState title="Your company isn't set up yet" tall>
          Confirming your work email and adding your company are not part of this build yet. When
          they are, you will do both here before posting a role.
        </EmptyState>
      )}
    </Card>
  );
}
