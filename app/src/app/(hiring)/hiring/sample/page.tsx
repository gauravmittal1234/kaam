import type { Metadata } from 'next';
import { SampleApplicationView } from '@/modules/hiring/components';

export const metadata: Metadata = { title: 'A sample application' };
export const dynamic = 'force-dynamic';

/** Made up from end to end: no company and no person is looked up for it. */
export default function SampleApplicationPage() {
  return <SampleApplicationView />;
}
