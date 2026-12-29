import { expect, it } from 'vitest';
import type { NextStep } from '@/modules/next-steps';
import { groupAdded } from './added';

const names = { companyName: 'Orchard Labs', roleTitle: 'Group PM' };
const step = (key: string) => ({ key, section: 'applications', pitchId: null }) as NextStep;
const app = { pitchId: 7, companyName: 'Tidewater', roleTitle: 'PM', stage: 'sent' as const };

it('is one row for one company and role, at the furthest stage, with the most pressing step', () => {
  const steps = [step('offer-3'), step('interview-1'), step('interview-9')];
  const rows = groupAdded({
    interviews: [
      { ...names, id: 1, pitchId: null, status: 'booked' },
      { ...names, id: 2, pitchId: null, status: 'cancelled' },
      { ...names, id: 4, pitchId: 7, status: 'booked' },
      { companyName: 'Tidewater', roleTitle: 'Lead', id: 9, pitchId: null, status: 'booked' },
    ],
    offers: [{ ...names, companyName: 'orchard labs Pvt Ltd', id: 3, pitchId: null }],
    steps,
    applications: [app],
  });
  expect(rows).toHaveLength(2);
  expect(rows[0]).toMatchObject({
    stage: 'offer',
    interviewIds: [1],
    offerIds: [3],
    step: steps[0],
    href: '/offers/3',
    likely: null,
  });
  expect(rows[1]).toMatchObject({ stage: 'interview', interviewIds: [9], likely: { pitchId: 7 } });
});

it('keeps one that nothing waits on: it is not forgotten', () => {
  const [row] = groupAdded({
    interviews: [{ ...names, id: 1, pitchId: null, status: 'booked' }],
    offers: [],
    steps: [],
    applications: [],
  });
  expect(row).toMatchObject({ step: null, stage: 'interview', href: '/offers' });
});
