import type { ReactNode } from 'react';
import { requirePageUser } from '@/lib/auth';

/** A screen that is one thing only: a candidate's, with no navigation around it. */
export default async function StageLayout({ children }: { children: ReactNode }) {
  await requirePageUser('candidate');
  return children;
}
