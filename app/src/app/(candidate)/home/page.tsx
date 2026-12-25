import type { Metadata } from 'next';
import { Card, CardHeader, EmptyState } from '@/components/ui';
import { requirePageUser } from '@/lib/auth';

export const metadata: Metadata = { title: 'Home' };

export default async function CandidateHomePage() {
  await requirePageUser('candidate');
  return (
    <Card>
      <CardHeader level={1} title="Home" />
      <EmptyState title="Your profile isn't set up yet" tall>
        Profile setup is not part of this build yet. When it is, you will add your resume and what
        you are looking for here, and your matches will follow.
      </EmptyState>
    </Card>
  );
}
