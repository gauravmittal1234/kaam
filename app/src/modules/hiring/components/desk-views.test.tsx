import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it, vi } from 'vitest';
import { TeamInterviewsCard } from '@/modules/interviews/components';
import { ToastProvider } from '@/components/ui';
import type { AttentionItem } from '../inbox';
import type { CompanyRoleSummary } from '../roles';
import { TeamView } from './CompanyViews';
import type { CompanyRoleDetail } from '../roles';
import { RoleFormView } from './HiringViews';
import { RolesTable } from './RoleViews';
import { Triage } from './Triage';

vi.mock('next/navigation', () => ({
  useRouter: () => ({ refresh: () => undefined, push: () => undefined }),
  usePathname: () => '/hiring',
}));

const now = new Date('2026-12-26T06:00:00Z');

describe('somebody waiting on Home', () => {
  it('has the one next step on the row, named with the person', () => {
    const item = {
      kind: 'interview_to_plan',
      applicationId: 7,
      candidateName: 'Asha Sample',
      roleTitle: 'Senior Product Manager',
      idea: 'An idea',
      note: null,
    } as unknown as AttentionItem;
    const html = renderToStaticMarkup(<Triage waiting={[item]} reads={[]} />);
    expect(html).toMatch(
      /href="\/hiring\/applications\/7#offer-times"[^>]*>Offer times<span class="visually-hidden">: Asha Sample/,
    );
  });
});

const role = (change: Partial<CompanyRoleSummary>) =>
  ({
    roleId: 3,
    title: 'Staff Engineer',
    source: 'kaam',
    isOpen: true,
    isEditable: true,
    places: ['Pune'],
    listedAt: now,
    counts: {},
    total: 0,
    ...change,
  }) as CompanyRoleSummary;
const table = (roles: CompanyRoleSummary[]) =>
  renderToStaticMarkup(<RolesTable roles={roles} arrivals={new Map()} caption="Roles" now={now} />);

describe('editing a role', () => {
  it('opens with the questions it asks, so that saving does not delete them', () => {
    const posted = {
      workMode: 'onsite',
      location: 'Pune',
      description: 'Build it.',
      skills: [],
      applyMethod: 'kaam',
      applyLink: null,
      questions: [
        {
          id: 1,
          kind: 'yes_no',
          prompt: 'Have you run a warehouse?',
          options: [],
          isRequired: true,
        },
      ],
    };
    const html = renderToStaticMarkup(
      <ToastProvider>
        <RoleFormView
          role={{ ...role({}), posted, pay: null } as unknown as CompanyRoleDetail}
          company={{ name: 'Harbour (fictional)', isReviewed: true }}
        />
      </ToastProvider>,
    );
    expect(html).toContain('Have you run a warehouse?');
  });
});

describe('roles nobody came for', () => {
  it('say what to do, with no columns of nothing', () => {
    const html = table([role({})]);
    expect(html).toContain('href="/hiring/roles/3/edit"');
    expect(html).toContain('Add the pay');
    expect(html).not.toContain('Last 14 days');
    expect(html).not.toContain('>None<');
  });
  it('ask for nothing without a reason', () => {
    expect(table([role({ hasPay: true })])).not.toContain('/edit"');
    const listedAt = new Date(now.getTime() - 8 * 86_400_000);
    expect(table([role({ hasPay: true, listedAt })])).toContain('Improve the role');
    // Nobody can apply while Rolish checks the company, so nothing about the role is why.
    const waiting = renderToStaticMarkup(
      <RolesTable
        roles={[role({ listedAt })]}
        arrivals={new Map()}
        caption="Roles"
        now={now}
        isInReview
      />,
    );
    expect(waiting).toContain('Waiting for review');
    expect(waiting).not.toContain('/edit"');
  });
  it('from a job board can be posted here, and a closed one asks for nothing', () => {
    expect(table([role({ source: 'feed', isEditable: false })])).toContain(
      'Post it on Rolish to take applications',
    );
    expect(table([role({ isOpen: false })])).not.toContain('Add the pay');
  });
});

describe('the interviews of one applicant', () => {
  const card = (isDoorShown: boolean) =>
    renderToStaticMarkup(
      <ToastProvider>
        <TeamInterviewsCard
          applicationId={7}
          candidateName="Asha Sample"
          interviews={[]}
          busy={[]}
          isClosed={false}
          isDoorShown={isDoorShown}
          now={now}
        />
      </ToastProvider>,
    );
  it('has the button only when the head of the page does not', () => {
    expect(card(false)).toMatch(/<button[^>]*>(?:(?!<\/button>).)*Offer times/);
    expect(card(true)).not.toMatch(/<button[^>]*>(?:(?!<\/button>).)*Offer times/);
  });
});

describe('Team', () => {
  const member = (id: number) => ({
    userId: id,
    name: `Person ${id}`,
    jobTitle: 'Recruiter',
    isYou: id === 1,
    checkedAt: now,
    openRoles: 0,
    roleTitles: [],
    cardsIn: 0,
    invitesOut: 0,
  });
  const html = (count: number) =>
    renderToStaticMarkup(
      <TeamView
        companyName="Tidewater Pay"
        domain="tidewater.example"
        team={Array.from({ length: count }, (_, at) => member(at + 1))}
        removed={[]}
        joinUrl="https://rolish.example/sign-in"
      />,
    );
  it('asks for a colleague first only while there is none', () => {
    const invite = 'Colleague’s work email';
    expect(html(1).indexOf(invite)).toBeLessThan(html(1).indexOf('Person 1'));
    expect(html(2).indexOf(invite)).toBeGreaterThan(html(2).indexOf('Person 2'));
  });
});
