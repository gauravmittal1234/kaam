import type { IconName } from '@/components/ui';
import { OFFER_TIMES } from '@/lib/desk-part';
import type { Need } from '../inbox';

/**
 * Each thing that waits: what happened, the same in a word or two for the edge of a row, what the
 * button says, and where it leads.
 */
export const NEED: Record<
  Need['kind'],
  {
    title: string;
    short: string;
    action: string;
    icon: IconName;
    href: (applicationId: number) => string;
  }
> = {
  times_asked: {
    title: 'Asked for other interview times',
    short: 'New times',
    action: 'Offer times',
    icon: 'calendar',
    href: (id) => `/hiring/applications/${id}#${OFFER_TIMES}`,
  },
  offer_accepted: {
    title: 'Accepted your offer',
    short: 'Accepted',
    action: 'Open offer',
    icon: 'check',
    href: (id) => `/hiring/applications/${id}#offer`,
  },
  offer_declined: {
    title: 'Declined your offer',
    short: 'Declined',
    action: 'Open offer',
    icon: 'x',
    href: (id) => `/hiring/applications/${id}#offer`,
  },
  unanswered_message: {
    title: 'Message to answer',
    short: 'To answer',
    action: 'Reply',
    icon: 'chat',
    href: (id) => `/hiring/messages?application=${id}`,
  },
  interview_over: {
    title: 'Interview is over',
    short: 'Interview over',
    action: 'Decide',
    icon: 'calendar',
    href: (id) => `/hiring/applications/${id}`,
  },
  offer_to_make: {
    title: 'No offer with them yet',
    short: 'Offer to make',
    action: 'Make an offer',
    icon: 'file',
    href: (id) => `/hiring/applications/${id}#offer`,
  },
  interview_to_plan: {
    title: 'No interview planned',
    short: 'To plan',
    action: 'Offer times',
    icon: 'calendar',
    href: (id) => `/hiring/applications/${id}#${OFFER_TIMES}`,
  },
  new_application: {
    title: 'New application',
    short: 'New',
    action: 'Review',
    icon: 'user',
    href: (id) => `/hiring/applications/${id}`,
  },
};
