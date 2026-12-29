import { describe, expect, it } from 'vitest';
import { followUpText } from './format';
import type { PlanView, RecipientView } from './types';

const person = (id: number, fullName: string): RecipientView => ({
  id,
  type: 'recruiter',
  fullName,
  email: `p${id}@tidewater.example`,
  nameSource: 'candidate',
  emailSource: 'candidate',
  emailConfidence: null,
  isEmailVerified: false,
  foundReason: null,
  emailProvenance: null,
  foundSourceUrl: null,
  isPutFirst: false,
});
const plan = (...later: RecipientView[]) =>
  ({
    to: person(1, 'Priya Example'),
    cc: null,
    followUps: later.map((recipient, index) => ({ afterDays: 7 * (index + 1), recipient })),
    missing: [],
    needAddress: [],
    skipped: [],
  }) satisfies PlanView;
const from = new Date('2026-12-29T06:00:00Z');

describe('what is said about follow-ups before sending', () => {
  it('is that none is planned, when nobody else is on the pitch', () => {
    expect(followUpText(plan(), from)).toMatch(/^No follow-up is planned/);
    expect(followUpText(null, from)).toMatch(/^No follow-up is planned/);
  });

  it('names each person and that nothing goes without approval', () => {
    const one = followUpText(plan(person(2, 'Rhea Example')), from);
    expect(one).toMatch(/drafted for Rhea Example about \d/);
    expect(one).toContain('It goes only if you approve it.');
    const two = followUpText(plan(person(2, 'Rhea Example'), person(3, 'Farah Example')), from);
    expect(two).toMatch(/Rhea Example.*then Farah Example/);
    expect(two).toContain('Each goes only if you approve it.');
  });
});
