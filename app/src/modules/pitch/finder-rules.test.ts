import { describe, expect, it } from 'vitest';
import {
  chooseFounders,
  chooseHiringManagers,
  chooseRecruiters,
  lookupsFor,
  preferredTitleIn,
  readRole,
  typesToFind,
  type Findable,
} from './finder-rules';

const role = (title: string, descriptionText = '', department: string | null = null) =>
  readRole({ title, descriptionText, department });

let count = 0;
const person = (position: string, extra: Partial<Findable> = {}): Findable => ({
  fullName: `Person ${(count += 1)}`,
  position,
  email: `p${count}@tidewater.example`,
  isVerified: false,
  provenance: 'worked_out',
  confidence: 'high',
  ...extra,
});
const managers = (
  title: string,
  positions: string[],
  options: { text?: string; tier?: 'small' | 'mid' | 'large' | null } = {},
) =>
  chooseHiringManagers(
    role(title, options.text),
    positions.map((position) => person(position)),
    options.tier ?? null,
  ).map((choice) => choice.person.position);

describe('which people to look for', () => {
  it('looks for the founder only at a small company, and a recruiter only at others', () => {
    expect(typesToFind('small')).toEqual(['founder', 'hiring_manager']);
    for (const tier of ['mid', 'large', null] as const) {
      expect(typesToFind(tier)).toEqual(['hiring_manager', 'recruiter']);
    }
  });

  it.each([
    ['Senior Product Manager, Checkout', 'product'],
    ['Backend Engineer II', 'it'],
    ['Data Scientist', 'it'],
    ['Product Designer', 'design'],
    ['Product Marketing Manager', 'marketing'],
    ['Enterprise Account Executive', 'sales'],
    ['Solutions Engineer', 'sales'],
    ['Customer Success Manager', 'support'],
    ['Financial Analyst', 'finance'],
    ['Legal Counsel', 'legal'],
    ['HR Business Partner', 'hr'],
    ['Supply Chain Manager', 'operations'],
  ])('looks for the manager of "%s" in %s', (title, department) => {
    expect(lookupsFor('hiring_manager', role(title))).toEqual([department]);
  });

  it('uses the department printed in the post when the title says nothing', () => {
    expect(lookupsFor('hiring_manager', role('Specialist II', '', 'Marketing'))).toEqual([
      'marketing',
    ]);
    expect(lookupsFor('hiring_manager', role('Specialist II'))).toEqual([]);
  });

  it('follows the title the post says the role reports to', () => {
    expect(
      lookupsFor(
        'hiring_manager',
        role('Solutions Architect', 'Reporting to the VP of Engineering.'),
      ),
    ).toEqual(['it']);
    expect(
      lookupsFor('hiring_manager', role('Chief of Staff', 'You will report to the CEO.')),
    ).toEqual(['executive']);
  });

  it('looks for recruiters in HR and founders among the executives', () => {
    expect(lookupsFor('recruiter', role('Backend Engineer'))).toEqual(['hr']);
    expect(lookupsFor('founder', role('Backend Engineer'))).toEqual(['executive']);
  });
});

describe('the title a post says the role reports to', () => {
  it.each([
    ['Reporting to the Director of Sales Engineering, you will…', 'Director of Sales Engineering'],
    ['This role reports to our Head of Design.', 'Head of Design'],
    ['You will report directly to the VP, Product and work with design.', 'VP, Product'],
    ['Reports into the CTO', 'CTO'],
    [
      'Reports to: Engineering Manager - Payments\nLocation: Pune',
      'Engineering Manager - Payments',
    ],
    ['You will report to the VP of Product and Design in Bengaluru.', 'VP of Product and Design'],
  ])('reads "%s"', (text, title) => {
    expect(preferredTitleIn(text)).toBe(title);
  });

  it.each([
    'Build reports to track revenue.',
    'Send reports to the head office every week.',
    'Reporting to Priya Example',
    'Report to work on time and lead by example.',
    'You will manage weekly reporting to stakeholders.',
  ])('reads nothing in "%s"', (text) => {
    expect(preferredTitleIn(text)).toBeNull();
  });
});

describe('the hiring manager', () => {
  it('is a leader of the role’s own area, with the reason said', () => {
    const [best] = chooseHiringManagers(
      role('Senior Product Manager, Checkout'),
      [person('Head of Sales'), person('Head of Product'), person('Product Manager')],
      null,
    );
    expect(best!.person.position).toBe('Head of Product');
    expect(best!.reason).toBe('Head of Product at the company; the role is in product');
  });

  it('is never a peer or somebody below the role', () => {
    expect(
      managers('Senior Product Manager', [
        'Product Manager',
        'Senior Product Manager',
        'Principal Product Manager',
        'Associate Product Manager',
      ]),
    ).toEqual([]);
    expect(managers('Engineering Manager', ['Engineering Manager', 'Tech Lead'])).toEqual([]);
    expect(managers('Director of Engineering', ['Head of Engineering', 'VP Engineering'])).toEqual([
      'VP Engineering',
    ]);
    expect(
      managers('Staff Software Engineer', ['Engineering Lead', 'Engineering Manager']),
    ).toEqual(['Engineering Manager']);
  });

  it('does not take a title with "manager" in it for a manager of people', () => {
    expect(
      managers('Account Executive', ['Key Account Manager', 'Regional Sales Manager']),
    ).toEqual(['Regional Sales Manager']);
    expect(managers('Customer Support Associate', ['Customer Success Manager'])).toEqual([]);
  });

  it('is not from another area, even with a shared word', () => {
    expect(
      managers('Software Engineer', [
        'Director of Sales Engineering',
        'Head of Customer Engineering',
        'Technical Recruiting Lead',
        'VP Marketing Technology',
      ]),
    ).toEqual([]);
    expect(
      managers('Product Manager', ['Director, Product Marketing', 'Head of Product Design']),
    ).toEqual([]);
    expect(managers('Operations Associate', ['Head of People Operations'])).toEqual([]);
  });

  it('leads engineering even when the team works on something else’s product', () => {
    const titles = ['Engineering Manager, Sales Platform', 'Sales Engineering Manager'];
    expect(managers('Software Engineer', titles)).toEqual(['Engineering Manager, Sales Platform']);
    expect(managers('Account Executive', titles)).toEqual(['Sales Engineering Manager']);
  });

  it('must hold the title now, and in a place that covers India', () => {
    expect(
      managers('Software Engineer', [
        'Former VP Engineering',
        'Ex-CTO',
        'Advisor, Engineering Leadership',
        'Executive Assistant to the CTO',
        'Director of Engineering, EMEA',
        'Head of Engineering, US',
      ]),
    ).toEqual([]);
    expect(
      managers('Software Engineer', ['Head of Engineering', 'Head of Engineering, India']),
    ).toEqual(['Head of Engineering, India', 'Head of Engineering']);
  });

  it('is close to the work at a large company and at the top of a small one', () => {
    const all = ['Engineering Manager', 'Chief Technology Officer', 'Director of Engineering'];
    expect(managers('Software Engineer', all, { tier: 'small' })[0]).toBe(
      'Chief Technology Officer',
    );
    expect(managers('Software Engineer', all, { tier: 'mid' })[0]).toBe('Director of Engineering');
    expect(managers('Software Engineer', all, { tier: 'large' })[0]).not.toBe(
      'Chief Technology Officer',
    );
  });

  it('is rather the one whose title shares the role’s subject', () => {
    expect(
      managers('Software Engineer, Payments', [
        'Engineering Manager, Growth',
        'Engineering Manager, Payments',
      ]),
    ).toEqual(['Engineering Manager, Payments', 'Engineering Manager, Growth']);
  });

  it('is rather the head of the whole area than of another part of it', () => {
    expect(
      managers('Product Manager, Checkout', ['Director of Product, Growth', 'Head of Product']),
    ).toEqual(['Head of Product', 'Director of Product, Growth']);
  });

  it('is first of all the one the post names by title', () => {
    const [best] = chooseHiringManagers(
      role('Solutions Engineer', 'Reporting to the Director of Sales Engineering, you will help.'),
      [person('VP Sales'), person('Director, Sales Engineering'), person('Head of Sales, India')],
      null,
    );
    expect(best!.person.position).toBe('Director, Sales Engineering');
    expect(best!.reason).toBe(
      'Director, Sales Engineering at the company; the post says the role reports to the Director of Sales Engineering',
    );
  });

  it('is the CEO only when the post says so', () => {
    expect(managers('Chief of Staff', ['Founder & CEO'])).toEqual([]);
    expect(
      managers('Chief of Staff', ['Founder & CEO'], { text: 'You will report to the CEO.' }),
    ).toEqual(['Founder & CEO']);
  });

  it('is nobody when the role’s area is not known', () => {
    expect(managers('Specialist II', ['Head of Product', 'CEO'])).toEqual([]);
  });

  it('prefers a checked address between two equals, and always gives the same order', () => {
    const people = [
      person('Head of Product', { email: 'b@tidewater.example' }),
      person('Head of Product', { email: 'c@tidewater.example', isVerified: true }),
      person('Head of Product', { email: 'a@tidewater.example' }),
    ];
    const order = (list: Findable[]) =>
      chooseHiringManagers(role('Product Manager'), list, null).map((item) => item.person.email[0]);
    expect(order(people)).toEqual(['c', 'a', 'b']);
    expect(order([...people].reverse())).toEqual(['c', 'a', 'b']);
  });
});

describe('the recruiter', () => {
  it('is somebody who hires, before somebody else in HR', () => {
    const chosen = chooseRecruiters(role('Software Engineer'), [
      person('HR Manager'),
      person('Campus Recruiter'),
      person('Technical Recruiter'),
      person('Talent Acquisition Lead'),
    ]);
    expect(chosen.map((item) => item.person.position)).toEqual([
      'Technical Recruiter',
      'Talent Acquisition Lead',
      'Campus Recruiter',
      'HR Manager',
    ]);
    expect(chosen[0]!.reason).toBe('Technical Recruiter at the company; hiring is their work');
    expect(chosen[3]!.reason).toBe('HR Manager at the company; works in HR');
  });

  it('is nobody from payroll, training, an internship, another region or the past', () => {
    expect(
      chooseRecruiters(role('Software Engineer'), [
        person('Payroll Specialist'),
        person('Learning and Development Manager'),
        person('HR Intern'),
        person('Recruiter, North America'),
        person('Former Recruiter'),
        person('Software Engineer'),
      ]),
    ).toEqual([]);
  });
});

describe('the founder', () => {
  it('is a founder, or else the chief executive', () => {
    const chosen = chooseFounders([
      person('Chief Executive Officer'),
      person('Co-Founder & CTO'),
      person('Head of Product'),
    ]);
    expect(chosen.map((item) => item.person.position)).toEqual([
      'Co-Founder & CTO',
      'Chief Executive Officer',
    ]);
    expect(chosen[0]!.reason).toBe('Co-Founder & CTO at the company, which is small');
  });

  it('is nobody who only works near one', () => {
    expect(
      chooseFounders(
        [
          'Founder’s Office',
          "Associate, Founder's Office",
          'Founding Engineer',
          'EA to CEO',
          'Office of the CEO',
          'Former Founder',
        ].map((title) => person(title)),
      ),
    ).toEqual([]);
  });
});
