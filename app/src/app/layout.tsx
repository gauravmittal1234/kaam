import type { Metadata, Viewport } from 'next';
import { Inter } from 'next/font/google';
import { headers } from 'next/headers';
import type { ReactNode } from 'react';
import { FocusKeeper, ToastProvider } from '@/components/ui';
import { getConfig } from '@/lib/config';
import '@/styles/tokens.css';
import '@/styles/base.css';

// One family. With its optical size axis, large text takes Inter's display cut by itself.
const inter = Inter({
  subsets: ['latin'],
  axes: ['opsz'],
  variable: '--font-inter',
  display: 'swap',
});

export function generateMetadata(): Metadata {
  const { appName, invitedEmails } = getConfig();
  return {
    title: { default: appName, template: `%s · ${appName}` },
    referrer: 'strict-origin-when-cross-origin',
    // While Rolish is private, search engines are asked to leave it out.
    ...(invitedEmails ? { robots: { index: false, follow: false } } : {}),
  };
}

export const viewport: Viewport = { width: 'device-width', initialScale: 1, themeColor: '#ffffff' };

export default async function RootLayout({ children }: { children: ReactNode }) {
  // Reading the request makes every page render per request, which the
  // Content-Security-Policy nonce (set in src/proxy.ts) depends on.
  await headers();
  return (
    <html lang="en" className={inter.variable}>
      <body>
        <a className="skip" href="#main">
          Skip to content
        </a>
        <FocusKeeper />
        <ToastProvider>{children}</ToastProvider>
      </body>
    </html>
  );
}
