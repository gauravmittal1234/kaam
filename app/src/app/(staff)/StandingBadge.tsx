import { Badge } from '@/components/ui';

/** What Rolish thinks of a company, in a word or two. */
export function StandingBadge({
  isReviewed,
  isOnHold,
  isDeclined,
}: {
  isReviewed: boolean;
  isOnHold: boolean;
  isDeclined: boolean;
}) {
  if (isDeclined) return <Badge tone="red">Declined</Badge>;
  if (isOnHold) return <Badge tone="red">On hold</Badge>;
  return isReviewed ? (
    <Badge tone="green">Reviewed</Badge>
  ) : (
    <Badge tone="amber">Not reviewed</Badge>
  );
}
