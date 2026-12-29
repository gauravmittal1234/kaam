import type { Metadata } from 'next';
import { requirePageUser } from '@/lib/auth';
import { isPathHidden } from '@/modules/guide';
import { HiringHow } from '@/modules/hiring/components';
import { HowItWorks } from '@/modules/guide/components';

export const metadata: Metadata = { title: 'How Rolish works' };
export const dynamic = 'force-dynamic';

export default async function HiringHowItWorksPage() {
  const user = await requirePageUser('hiring');
  return (
    <HowItWorks who="hiring" isPathHidden={await isPathHidden(user.id)}>
      <HiringHow />
    </HowItWorks>
  );
}
