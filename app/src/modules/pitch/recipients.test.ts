import { describe, expect, it } from 'vitest';
import {
  findCareersInbox,
  findContactsInPosting,
  planRecipients,
  tierForSizeBand,
  type PlanRecipient,
} from './recipients';

const person = (type: PlanRecipient['type'], email: string | null = `${type}@acme.example`) => ({
  id: type.length,
  type,
  email,
});
const all = [
  person('careers_inbox'),
  person('founder'),
  person('recruiter'),
  person('hiring_manager'),
];

describe('tierForSizeBand', () => {
  it('maps a size band to a tier only when the band sits wholly inside it', () => {
    expect(tierForSizeBand('1-10')).toBe('small');
    expect(tierForSizeBand('11-50')).toBe('small');
    expect(tierForSizeBand('51-200')).toBe('mid');
    expect(tierForSizeBand('1,001-5,000')).toBe('large');
    expect(tierForSizeBand('5,000+')).toBe('large');
  });

  it('takes a band that straddles 500 as the smaller tier: the first two are the same in both', () => {
    expect(tierForSizeBand('201-1,000')).toBe('mid');
    expect(planRecipients('mid', all).to).toEqual(planRecipients('large', all).to);
    expect(planRecipients('mid', all).cc).toEqual(planRecipients('large', all).cc);
  });

  it('gives no tier for no band, or one it cannot read', () => {
    expect(tierForSizeBand(null)).toBeNull();
    expect(tierForSizeBand('lots')).toBeNull();
  });
});

describe('planRecipients', () => {
  const slots = (plan: ReturnType<typeof planRecipients>) => ({
    to: plan.to?.type ?? null,
    cc: plan.cc?.type ?? null,
    followUps: plan.followUps.map((item) => [item.recipient.type, item.afterDays]),
    skipped: plan.skipped,
    missing: plan.missing,
  });

  it('under about 50 people: founder, copy to the careers inbox, then the hiring manager', () => {
    expect(slots(planRecipients('small', all))).toEqual({
      to: 'founder',
      cc: 'careers_inbox',
      followUps: [['hiring_manager', 4]],
      skipped: ['recruiter'],
      missing: [],
    });
  });

  it('about 50 to 500: hiring manager, copy to the recruiter, then founder, then careers inbox', () => {
    expect(slots(planRecipients('mid', all))).toEqual({
      to: 'hiring_manager',
      cc: 'recruiter',
      followUps: [
        ['founder', 4],
        ['careers_inbox', 8],
      ],
      skipped: [],
      missing: [],
    });
  });

  it('over about 500: hiring manager, copy to the recruiter, then careers inbox; founders are left out', () => {
    expect(slots(planRecipients('large', all))).toEqual({
      to: 'hiring_manager',
      cc: 'recruiter',
      followUps: [['careers_inbox', 4]],
      skipped: ['founder'],
      missing: [],
    });
  });

  it('moves the next person up when one is unknown, and says who is missing', () => {
    const plan = planRecipients('mid', [person('recruiter'), person('careers_inbox')]);
    expect(slots(plan)).toEqual({
      to: 'recruiter',
      cc: 'careers_inbox',
      followUps: [],
      skipped: [],
      missing: ['hiring_manager', 'founder'],
    });
  });

  it('cannot send to someone with a name but no address', () => {
    const named = person('hiring_manager', null);
    const plan = planRecipients('large', [named, person('recruiter')]);
    expect(plan.to?.type).toBe('recruiter');
    expect(plan.cc).toBeNull();
    expect(plan.needAddress).toEqual([named]);
    expect(plan.missing).toEqual(['careers_inbox']);
  });
});

describe('findContactsInPosting', () => {
  it('reads a labelled hiring manager and recruiter, with an address only when the posting gives one', () => {
    const found = findContactsInPosting(
      [
        'Own the checkout.',
        'Hiring manager: Priya Example (priya.example@tidewater.example)',
        'RECRUITER - Dev Placeholder will read every application',
        'Questions? Write to careers@tidewater.example.',
      ].join('\n'),
      'tidewater.example',
    );
    expect(found).toEqual([
      {
        type: 'hiring_manager',
        fullName: 'Priya Example',
        email: 'priya.example@tidewater.example',
      },
      { type: 'recruiter', fullName: 'Dev Placeholder', email: null },
      { type: 'careers_inbox', fullName: null, email: 'careers@tidewater.example' },
    ]);
  });

  it('never makes a person out of unlabelled names, company names or sentences', () => {
    expect(
      findContactsInPosting(
        'You will work with Priya Example and report to the Head of Product. Tidewater Pay is hiring. Contact us at Bengaluru Office.',
        'tidewater.example',
      ),
    ).toEqual([]);
  });

  it('does not take a person’s address at another domain, or a personal mailbox, as a careers inbox', () => {
    expect(
      findContactsInPosting(
        'Send your resume to jobs@other.example or to priya@tidewater.example',
        'tidewater.example',
      ),
    ).toEqual([]);
  });
});

describe('findCareersInbox', () => {
  it('picks a careers-like address on the company’s own domain or a subdomain', () => {
    expect(
      findCareersInbox(
        ['ceo@tidewater.example', 'press@tidewater.example', 'jobs@mail.tidewater.example'],
        'tidewater.example',
      ),
    ).toBe('jobs@mail.tidewater.example');
  });

  it('returns nothing rather than a general or off-domain address', () => {
    expect(
      findCareersInbox(
        ['hello@tidewater.example', 'careers@elsewhere.example'],
        'tidewater.example',
      ),
    ).toBeNull();
    expect(findCareersInbox(['careers@tidewater.example'], null)).toBeNull();
  });
});

describe('with no size known', () => {
  const first = (people: PlanRecipient[]) => {
    const plan = planRecipients(null, people);
    return [plan.to?.type ?? null, plan.cc?.type ?? null, plan.followUps.length];
  };
  it('writes to a named hiring manager first, then the recruiter, the founder and the inbox', () => {
    expect(first(all)).toEqual(['hiring_manager', 'recruiter', 2]);
    expect(first([person('careers_inbox'), person('founder')])).toEqual([
      'founder',
      'careers_inbox',
      0,
    ]);
  });
  it('has somebody to write to as long as one address is known', () => {
    for (const one of all) expect(first([one])).toEqual([one.type, null, 0]);
    expect(first([])).toEqual([null, null, 0]);
    expect(first([person('hiring_manager', null)])).toEqual([null, null, 0]);
  });
});

describe('the person puts somebody first', () => {
  it('goes to them, whatever the size says, and the rest keep their order', () => {
    const people = all.map((one) => ({ ...one, isPutFirst: one.type === 'recruiter' }));
    const plan = planRecipients('mid', people);
    expect(plan.to?.type).toBe('recruiter');
    expect(plan.cc?.type).toBe('hiring_manager');
    expect(plan.followUps.map((item) => item.recipient.type)).toEqual(['founder', 'careers_inbox']);
  });
  it('changes nothing for somebody without an address, or left out at that size', () => {
    const noAddress = [
      { ...person('recruiter', null), isPutFirst: true },
      { ...person('hiring_manager'), isPutFirst: false },
    ];
    expect(planRecipients('mid', noAddress).to?.type).toBe('hiring_manager');
    const founder = all.map((one) => ({ ...one, isPutFirst: one.type === 'founder' }));
    expect(planRecipients('large', founder).to?.type).toBe('hiring_manager');
  });
});
