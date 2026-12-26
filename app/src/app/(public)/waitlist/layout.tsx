import type { Metadata } from 'next';
import type { ReactNode } from 'react';
import { Shell } from '@/components/shell/Shell';
import { TopBar } from '@/components/shell/TopBar';
import { getConfig } from '@/lib/config';

/** `src/proxy.ts` adds no-referrer and no-store: the address is what lets someone in here. */
export const metadata: Metadata = {
  title: 'Early access',
  robots: { index: false, follow: false },
};

export default function WaitlistLayout({ children }: { children: ReactNode }) {
  return (
    <>
      <TopBar appName={getConfig().appName} homeHref="/" />
      <Shell narrow>{children}</Shell>
    </>
  );
}
