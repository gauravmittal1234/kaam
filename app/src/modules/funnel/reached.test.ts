import { describe, expect, it } from 'vitest';
import type { OwnStages } from '@/modules/hiring';
import type { SentApplication } from '@/modules/outreach';
import { countSteps, reachedSteps, type ReachedFacts } from './reached';

const steps = (
  sent: Partial<SentApplication>,
  rest: Partial<Omit<ReachedFacts, 'sent' | 'hiring'>> & { team?: Partial<OwnStages> } = {},
) => {
  const { team, ...facts } = rest;
  const list = reachedSteps({
    sent: [
      {
        roleId: 1,
        pitchId: 1,
        roleTitle: 'Role',
        companyName: 'Company',
        day: '2026-12-01',
        stages: ['sent'],
        hasReply: false,
        ...sent,
      },
    ],
    hiring: team ? [{ pitchId: 1, stages: [], hasActed: false, ...team }] : [],
    interviews: [],
    offers: [],
    ...facts,
  });
  return list[0]!.steps.join(' ');
};

describe('the steps an application reached', () => {
  it('keeps what was reached when it ended', () => {
    expect(steps({ stages: ['interview', 'not_a_fit'], hasReply: true })).toBe(
      'applied replied interview',
    );
    expect(steps({ stages: ['replied', 'interview', 'offer', 'withdrawn'] })).toBe(
      'applied replied interview offer',
    );
    expect(steps({ stages: ['closed'] })).toBe('applied');
    expect(
      steps({}, { team: { stages: ['interview', 'not_moving_forward'], hasActed: true } }),
    ).toBe('applied replied interview');
  });

  it('takes a step back on the line as a correction', () => {
    expect(steps({ stages: ['offer', 'interview'] })).toBe('applied interview');
    expect(steps({ stages: ['replied', 'interview', 'sent'] })).toBe('applied');
  });

  it('counts a reply only when one came or the hiring team acted', () => {
    expect(steps({ stages: ['interview'] })).toBe('applied interview');
    expect(steps({ hasReply: true })).toBe('applied replied');
    expect(steps({}, { team: { hasActed: false } })).toBe('applied');
    expect(steps({}, { team: { stages: ['shortlisted'], hasActed: true } })).toBe(
      'applied replied',
    );
  });

  it('reads interviews and offers, once for each application', () => {
    const booked = { pitchId: 1, status: 'booked' };
    expect(steps({}, { interviews: [booked, booked] })).toBe('applied interview');
    expect(steps({}, { interviews: [{ pitchId: 1, status: 'cancelled' }] })).toBe('applied');
    expect(steps({}, { offers: [{ pitchId: 1 }] })).toBe('applied interview offer');
    expect(steps({}, { interviews: [{ pitchId: null, status: 'booked' }] })).toBe('applied');
    expect(steps({}, { team: { stages: ['hired'], hasActed: true } })).toBe(
      'applied replied interview offer',
    );
  });

  it('adds up', () => {
    expect(countSteps([])).toEqual({ applied: 0, replied: 0, interview: 0, offer: 0 });
  });
});
