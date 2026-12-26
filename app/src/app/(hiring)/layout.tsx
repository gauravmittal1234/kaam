import type { ReactNode } from 'react';
import { HiringFrame } from '@/components/shell/HiringFrame';

/** Every hiring screen: signed in, and a hiring member. */
export default function HiringLayout({ children }: { children: ReactNode }) {
  return <HiringFrame>{children}</HiringFrame>;
}
