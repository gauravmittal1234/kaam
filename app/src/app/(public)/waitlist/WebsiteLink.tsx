import type { ReactNode } from 'react';
import { ButtonLink } from '@/components/ui';
import { getConfig } from '@/lib/config';

/** The way back to the website with the form. Nothing where no website is set. */
export function WebsiteLink({ children }: { children: ReactNode }) {
  const { siteOrigin } = getConfig().waitlist;
  return siteOrigin ? (
    <ButtonLink href={siteOrigin} variant="primary">
      {children}
    </ButtonLink>
  ) : null;
}
