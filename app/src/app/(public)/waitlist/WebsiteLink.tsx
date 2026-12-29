import type { ReactNode } from 'react';
import { ButtonLink } from '@/components/ui';
import { getConfig } from '@/lib/config';

/** The way back to the website with the form. Without a website, the app's front door. */
export function WebsiteLink({ children }: { children: ReactNode }) {
  const { isInviteRequestOn, waitlist } = getConfig();
  const { siteOrigin, isOpen } = waitlist;
  if (isInviteRequestOn && !isOpen) {
    return (
      <ButtonLink href="/invite" variant="primary">
        {children}
      </ButtonLink>
    );
  }
  return siteOrigin ? (
    <ButtonLink href={siteOrigin} variant="primary">
      {children}
    </ButtonLink>
  ) : (
    <HomeLink />
  );
}

/** For a page that ends here: the way on to Rolish. */
export function HomeLink() {
  return (
    <ButtonLink href={getConfig().waitlist.siteOrigin ?? '/'} variant="primary">
      Go to Rolish
    </ButtonLink>
  );
}
