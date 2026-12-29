import type { AccountKind } from '@/lib/db/schema';
import { TryCandidate } from './TryCandidate';
import { TryHiring } from './TryHiring';

/** The working samples, for somebody with no account: they end at the door. */
export function TryPublic({ side }: { side: AccountKind }) {
  return side === 'candidate' ? (
    <TryCandidate end={{ href: '/sign-in', label: 'Start with your email' }} />
  ) : (
    <TryHiring end={{ href: '/sign-in?as=hiring', label: 'Start with your work email' }} />
  );
}
