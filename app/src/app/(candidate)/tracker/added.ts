import type { OwnInterview } from '@/modules/interviews';
import type { NextStep } from '@/modules/next-steps';
import type { OwnOffer } from '@/modules/offers';
import {
  applicationKey,
  likelyApplication,
  type ApplicationChoice,
} from '@/modules/outreach/application-choice';

/**
 * What the candidate added that belongs to no application here. One company and role is one
 * row, however many interviews and offers it has, in the list, on the board and in the counts.
 */
export interface Added {
  key: string;
  companyName: string;
  roleTitle: string;
  stage: 'interview' | 'offer';
  interviewIds: number[];
  offerIds: number[];
  /** What waits, the most pressing of it. */
  step: NextStep | null;
  href: string;
  /** The application it may belong to after all. */
  likely: ApplicationChoice | null;
}

export function groupAdded({
  interviews,
  offers,
  steps,
  applications,
}: {
  interviews: Pick<OwnInterview, 'id' | 'pitchId' | 'status' | 'companyName' | 'roleTitle'>[];
  offers: Pick<OwnOffer, 'id' | 'pitchId' | 'companyName' | 'roleTitle'>[];
  steps: NextStep[];
  applications: ApplicationChoice[];
}): Added[] {
  const rows = new Map<string, Added>();
  const rowOf = (item: { companyName: string; roleTitle: string }): Added => {
    const key = applicationKey(item);
    const row = rows.get(key) ?? {
      key,
      companyName: item.companyName,
      roleTitle: item.roleTitle,
      stage: 'interview' as const,
      interviewIds: [],
      offerIds: [],
      step: null,
      href: '/offers',
      likely: likelyApplication(applications, item),
    };
    rows.set(key, row);
    return row;
  };
  for (const offer of offers) {
    if (offer.pitchId !== null) continue;
    const row = rowOf(offer);
    row.stage = 'offer';
    row.offerIds.push(offer.id);
    row.href = `/offers/${row.offerIds[0]}`;
  }
  for (const interview of interviews) {
    if (interview.pitchId !== null || interview.status === 'cancelled') continue;
    rowOf(interview).interviewIds.push(interview.id);
  }
  const place = (row: Added) => (row.step ? steps.indexOf(row.step) : steps.length);
  for (const row of rows.values()) {
    const mine = new Set([
      ...row.offerIds.map((id) => `offer-${id}`),
      ...row.interviewIds.flatMap((id) => [`interview-${id}`, `times-${id}`, `went-${id}`]),
    ]);
    row.step = steps.find((step) => mine.has(step.key)) ?? null;
  }
  return [...rows.values()].sort((a, b) => place(a) - place(b));
}
