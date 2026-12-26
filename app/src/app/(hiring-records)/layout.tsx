import type { ReactNode } from 'react';
import { HiringFrame } from '@/components/shell/HiringFrame';

/**
 * Hiring screens for one record of the caller's own company, which must answer a real 404
 * for another company's. This group deliberately has no `loading.tsx`: once a loading
 * state has been sent the status is fixed at 200.
 */
export default function HiringRecordLayout({ children }: { children: ReactNode }) {
  return <HiringFrame>{children}</HiringFrame>;
}
