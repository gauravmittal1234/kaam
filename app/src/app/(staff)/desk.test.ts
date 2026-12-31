import { createElement, type ReactNode } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { afterAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { ToastProvider } from '@/components/ui';
import { createSession } from '@/lib/auth/sessions';
import { addStaff, createStaffSession, removeStaff, type StaffMember } from '@/lib/auth/staff';
import { closeDb, getPool } from '@/lib/db';
import { createPost, listReportQueue, reportContent } from '@/modules/groups';
import { hoursAfter, makeWorld, memberIdOf, type World } from '@/modules/groups/testing';
import { holdCompany, listCompaniesOnHold } from '@/modules/companies';
import { getCompanyStanding, listCompaniesToReview, listCompanyPeople } from '@/modules/hiring';
import { getSessionForStaff, listInsiderReports, reportProblem } from '@/modules/insiders';
import { addInsider, book, NOW } from '@/modules/insiders/testing';
import { listStaffActions } from '@/modules/staff';
import { currentNotice, joinWaitlist, listWaitlist } from '@/modules/waitlist';
import { resetPorts } from '@/ports/registry';
import { resetDatabase } from '@/test/db';
import { addVerifiedHiringUser, captureNotices } from '@/test/hiring';

const jar = new Map<string, string>();
vi.mock('next/headers', () => ({
  cookies: async () => ({
    get: (name: string) => (jar.has(name) ? { name, value: jar.get(name) } : undefined),
    set: (name: string, value: string) => void jar.set(name, value),
  }),
  headers: async () => new Headers(),
}));
vi.mock('next/cache', () => ({ revalidatePath: () => undefined }));
vi.mock('next/navigation', () => ({
  notFound: () => {
    throw new Error('NOT_FOUND');
  },
  redirect: (to: string) => {
    throw new Error(`REDIRECT ${to}`);
  },
  useRouter: () => ({ push: () => {} }),
}));

const actions = await import('./actions');
const exportRoute = await import('./staff/waitlist/export/route');

let staff: StaffMember;
let world: World;
let postId: number;
let reportId: number;

const form = (fields: Record<string, string | number>): FormData => {
  const data = new FormData();
  for (const [name, value] of Object.entries(fields)) data.set(name, String(value));
  return data;
};
type Action = (typeof actions)['approveCompanyAction'];
const act = (action: Action, fields: Record<string, string | number>) => action({}, form(fields));
const exportRequest = (origin = 'http://localhost:3100') =>
  new Request('http://localhost:3100/staff/waitlist/export', {
    method: 'POST',
    headers: { Origin: origin, Host: 'localhost:3100' },
  });
const YES = { confirmed: 'yes' };

async function signInAsStaff(): Promise<void> {
  jar.clear();
  jar.set('rolish_staff', (await createStaffSession(staff.id)).token);
}
const lastAction = async () => (await listStaffActions({ limit: 1 }))[0];

beforeEach(async () => {
  await resetDatabase();
  captureNotices();
  staff = await addStaff('desk.one@staff.example.test', 'Desk One');
  world = await makeWorld();
  postId = (
    await createPost(world.ben, world.groupId, { body: 'reported words' }, { now: hoursAfter(1) })
  ).postId as number;
  ({ reportId } = await reportContent(world.asha, {
    kind: 'post',
    id: postId,
    category: 'impersonation',
  }));
  await signInAsStaff();
});
afterAll(async () => {
  resetPorts();
  await closeDb();
});

describe('everyone else', () => {
  const everything = async () => {
    const fields = form({
      ...YES,
      companyId: 100,
      userId: world.hira,
      heldId: 100,
      decision: 'attached',
      reportId,
      reasonCode: 'terms',
      what: 'content',
      sessionId: 100,
      cause: 'completed',
      refund: 0,
      payout: 0,
      resolution: 'no_action',
      insiderId: 100,
      reason: 'because',
      entryId: 100,
      email: 'asha@example.test',
    });
    await expect(exportRoute.POST(exportRequest())).rejects.toThrow('NOT_FOUND');
    for (const [name, action] of Object.entries(actions)) {
      await expect((action as Action)({}, fields), name).rejects.toThrow('NOT_FOUND');
    }
    expect((await listReportQueue())[0]).toMatchObject({
      needsDecision: true,
      acknowledgedAt: null,
    });
    expect(await listStaffActions()).toEqual([]);
  };

  it('signed out gets "not found" from every action, and nothing changes', async () => {
    jar.clear();
    await everything();
  });

  it('signed in as a candidate or a hiring user too', async () => {
    for (const userId of [world.asha, world.hira]) {
      jar.clear();
      const { token } = await createSession(userId);
      jar.set('rolish_session', token);
      await everything();
      // Putting that token in the staff cookie does not help.
      jar.set('rolish_staff', token);
      await everything();
    }
  });

  it('a removed staff person is refused with the session they had', async () => {
    expect((await act(actions.approveCompanyAction, { companyId: 'x' })).error).toBeTruthy();
    await removeStaff(staff.email);
    await everything();
  });
});

/** Approves what the screen showed. */
async function approve(companyId: number) {
  const { rows } = await getPool().query(
    `SELECT name, coalesce(website_domain, '') AS website FROM companies WHERE id = $1`,
    [companyId],
  );
  return act(actions.approveCompanyAction, { companyId, ...rows[0] });
}

describe('companies', () => {
  const added = async () =>
    (
      await addVerifiedHiringUser('meera', 'meera@harbourline.example', {
        companyName: 'Harbourline (fictional)',
      })
    ).companyId;

  it('are approved, and an approval can be taken back', async () => {
    const companyId = await added();
    expect((await approve(companyId)).ok).toBeTruthy();
    expect((await getCompanyStanding(companyId))?.isReviewed).toBe(true);
    expect(await lastAction()).toMatchObject({
      staffName: 'Desk One',
      action: 'company.approve',
      subjectId: companyId,
      outcome: 'done',
    });
    // Pressed twice: nothing changes, and staff are told so.
    expect((await approve(companyId)).ok).toMatch(/already counts as reviewed/);
  });

  it('a stopped job board is tried again when a person says so, and only then', async () => {
    const add = async (name: string, provider: string, token: string, board = token) => {
      const { rows } = await getPool().query<{ id: number }>(
        `INSERT INTO companies (name, board_provider, board_token) VALUES ($1, $2, $3) RETURNING id`,
        [name, provider, token],
      );
      await getPool().query(
        `INSERT INTO board_stops (company_id, board, reason) VALUES ($1, $2, 'It answered 403.')`,
        [rows[0]!.id, `${provider}/${board}`],
      );
      return rows[0]!.id;
    };
    const lantern = await add('Lantern Labs (fictional)', 'lever', 'lantern');
    const tide = await add('Tidewater (fictional)', 'oracle', 'tide.fa.em2.oraclecloud.com_CX_1');
    await add('Moved (fictional)', 'lever', 'moved', 'its-old-board');
    const syncs = async () =>
      (await getPool().query("SELECT kind, payload FROM jobs WHERE kind LIKE 'roles.sync%'")).rows;
    const { default: Companies } = await import('./staff/companies/page');
    const page = async () =>
      renderToStaticMarkup(
        createElement(
          ToastProvider,
          null,
          (await Companies({
            params: Promise.resolve({}),
            searchParams: Promise.resolve({ show: 'boards' }),
          })) as ReactNode,
        ),
      );
    const before = await page();
    expect(before).toContain('It answered 403.');
    expect(before).toContain('Oracle Recruiting');
    expect(before).not.toContain('Moved (fictional)');
    expect(await syncs()).toEqual([]);

    const again = actions.tryBoardAgainAction;
    expect((await act(again, { companyId: lantern })).ok).toMatch(/read again now/);
    expect(await syncs()).toMatchObject([{ payload: { companyId: lantern } }]);
    expect(await lastAction()).toMatchObject({
      action: 'company.try_board_again',
      subjectId: lantern,
      outcome: 'done',
    });
    // Its kind of board is off: nothing is asked of it.
    expect((await act(again, { companyId: tide })).ok).toMatch(/switched on/);
    expect(await syncs()).toHaveLength(1);
    expect((await act(again, { companyId: lantern })).error).toMatch(/not stopped/);
    expect(await page()).toContain('No job board is stopped.');
  });

  it('any company is taken back by a hold, also one Rolish added itself, and lifted again', async () => {
    const { rows } = await getPool().query(
      `INSERT INTO companies (name) VALUES ('Curated (fictional)') RETURNING id`,
    );
    for (const companyId of [rows[0].id as number, await added()]) {
      const before = await getCompanyStanding(companyId);
      const hold = { companyId, reason: 'identity' };
      expect((await act(actions.holdCompanyAction, hold)).error).toMatch(/confirm/i);
      expect((await act(actions.holdCompanyAction, { ...hold, ...YES })).ok).toMatch(/on hold/);
      expect(await lastAction()).toMatchObject({
        action: 'company.hold',
        subjectId: companyId,
        detail: { reason: 'identity' },
        outcome: 'done',
      });
      expect(await getCompanyStanding(companyId)).toMatchObject({
        isReviewed: false,
        isOnHold: true,
      });
      expect(await listCompaniesOnHold()).toMatchObject([
        { id: companyId, by: `staff:${staff.id}`, reason: 'identity' },
      ]);
      // Approving does not get round a hold, and a second hold changes nothing.
      expect((await approve(companyId)).error).toMatch(/on hold/);
      expect((await act(actions.holdCompanyAction, { ...hold, ...YES })).error).toMatch(/already/);
      expect((await act(actions.liftHoldAction, { companyId })).ok).toBeTruthy();
      expect(await getCompanyStanding(companyId)).toEqual(before);
      expect((await act(actions.liftHoldAction, { companyId })).error).toBeTruthy();
    }
  });

  it('a company that waits is declined after a confirmation, and one that does not is refused', async () => {
    const companyId = await added();
    expect((await act(actions.declineCompanyAction, { companyId })).error).toMatch(/confirm/i);
    expect((await act(actions.declineCompanyAction, { companyId, ...YES })).ok).toMatch(/declined/);
    expect(await lastAction()).toMatchObject({ action: 'company.decline', subjectId: companyId });
    expect(await getCompanyStanding(companyId)).toMatchObject({ isOnHold: true, isDeclined: true });
    expect((await approve(companyId)).error).toMatch(/on hold/);
    const { rows } = await getPool().query(
      `INSERT INTO companies (name) VALUES ('Curated (fictional)') RETURNING id`,
    );
    const listed = { companyId: rows[0].id as number, ...YES };
    expect((await act(actions.declineCompanyAction, listed)).error).toMatch(/does not wait/);
  });

  it('a hold needs one of the reasons', async () => {
    const companyId = await added();
    const fields = { companyId, reason: 'because', ...YES };
    expect((await act(actions.holdCompanyAction, fields)).error).toBeTruthy();
    expect(await listCompaniesOnHold()).toEqual([]);
  });

  it('one person is removed from a company and let back, and the others stay', async () => {
    const { user, companyId } = await addVerifiedHiringUser('zed', 'zed@harbourline.example', {
      companyName: 'Harbourline (fictional)',
    });
    await addVerifiedHiringUser('yan', 'yan@harbourline.example');
    const who = { companyId, userId: user.id };
    expect((await act(actions.removePersonAction, who)).error).toMatch(/confirm/i);
    expect((await act(actions.removePersonAction, { ...who, ...YES })).ok).toBeTruthy();
    expect(await lastAction()).toMatchObject({
      action: 'company.remove_person',
      subjectId: companyId,
      detail: { userId: user.id },
    });
    const people = await listCompanyPeople(companyId);
    expect(people.verified).toHaveLength(1);
    expect(people.removed).toMatchObject([{ userId: user.id, by: `staff:${staff.id}` }]);
    expect((await act(actions.letPersonBackAction, who)).ok).toBeTruthy();
    expect((await act(actions.letPersonBackAction, who)).error).toBeTruthy();
  });

  it('a held name needs a confirmation, then is settled', async () => {
    const companyId = await added();
    const { rows } = await getPool().query(
      `INSERT INTO held_companies (user_id, matched_company_id, name, email_domain)
       VALUES ($1, $2, 'Harbourline (fictional)', 'harbourline-two.example') RETURNING id`,
      [world.hira, companyId],
    );
    const heldId = rows[0].id as number;
    const refused = { heldId, decision: 'refused' };
    expect((await act(actions.resolveHeldAction, refused)).error).toMatch(/confirm/i);
    expect((await act(actions.resolveHeldAction, { ...refused, ...YES })).ok).toBeTruthy();
    expect((await listCompaniesToReview()).held).toEqual([]);
    // Pressed twice: the second is refused, and that is on the record too.
    expect((await act(actions.resolveHeldAction, { ...refused, ...YES })).error).toBeTruthy();
    expect(await lastAction()).toMatchObject({
      action: 'held_company.refused',
      outcome: 'refused',
    });
  });
});

describe('group reports', () => {
  it('are acknowledged and dismissed', async () => {
    expect((await act(actions.acknowledgeReportAction, { reportId })).ok).toBeTruthy();
    expect((await act(actions.dismissReportAction, { reportId })).error).toMatch(/confirm/i);
    expect((await act(actions.dismissReportAction, { reportId, ...YES })).ok).toBeTruthy();
    expect(await listReportQueue()).toEqual([]);
  });

  it('take the reported post down, with the time the report was made as the time it arrived', async () => {
    const fields = { reportId, what: 'content', reasonCode: 'impersonation', reference: 'ref 7' };
    expect((await act(actions.takeDownAction, fields)).error).toMatch(/confirm/i);
    expect((await act(actions.takeDownAction, { ...fields, ...YES })).ok).toMatch(/within/);
    const { rows } = await getPool().query(
      `SELECT t.actor_label, t.reference, t.received_at = r.created_at AS same, p.removed_by
       FROM group_takedowns t JOIN group_reports r ON r.id = t.report_id
       JOIN group_posts p ON p.id = t.post_id`,
    );
    expect(rows).toEqual([
      { actor_label: `staff:${staff.id}`, reference: 'ref 7', same: true, removed_by: 'platform' },
    ]);
    const entry = await lastAction();
    expect(entry?.detail).toEqual({ what: 'content', reasonCode: 'impersonation' });
  });

  it('close the whole group', async () => {
    const fields = { reportId, what: 'group', reasonCode: 'court_order', ...YES };
    expect((await act(actions.takeDownAction, fields)).ok).toBeTruthy();
    const { rows } = await getPool().query('SELECT taken_down_at FROM groups');
    expect(rows[0].taken_down_at).toBeInstanceOf(Date);
  });

  it('remove a reported member', async () => {
    const memberId = await memberIdOf(world.groupId, world.ben);
    const about = await reportContent(world.asha, {
      kind: 'member',
      id: memberId,
      category: 'harassment',
    });
    const fields = { reportId: about.reportId, reasonCode: 'terms', ...YES };
    expect((await act(actions.removeMemberAction, fields)).ok).toBeTruthy();
    const { rows } = await getPool().query('SELECT removed_at FROM group_members WHERE id = $1', [
      memberId,
    ]);
    expect(rows[0].removed_at).toBeInstanceOf(Date);
    // A report about a post removes no member, whatever the browser sends.
    expect((await act(actions.removeMemberAction, { ...fields, reportId })).error).toBeTruthy();
  });

  it('refuse a made-up reason or number', async () => {
    const bad = { reportId, what: 'content', reasonCode: 'because', ...YES };
    expect((await act(actions.takeDownAction, bad)).error).toBeTruthy();
    expect(
      (await act(actions.dismissReportAction, { reportId: '1 OR 1=1', ...YES })).error,
    ).toBeTruthy();
    expect((await listReportQueue())[0]?.needsDecision).toBe(true);
  });
});

describe('insider sessions', () => {
  it('are settled, corrected, and their reports closed; an insider is suspended and let back', async () => {
    const { rows } = await getPool().query(
      `INSERT INTO companies (name, website_domain) VALUES ('Tidewater (fictional)', 'tidewater.example')
       RETURNING id`,
    );
    expect(rows).toHaveLength(1);
    const { insiderId } = await addInsider('ira', 'ira.w@tidewater.example');
    captureNotices();
    const sessionId = await book({ insiderId }, world.dev);
    await reportProblem(
      world.dev,
      { sessionId, category: 'conduct', details: 'rude' },
      { now: NOW },
    );
    const [open] = await listInsiderReports();

    const settle = { sessionId, cause: 'completed' };
    expect((await act(actions.settleSessionAction, settle)).error).toMatch(/confirm/i);
    expect((await act(actions.settleSessionAction, { ...settle, ...YES })).ok).toMatch(/₹420/);
    const adjust = { sessionId, refund: 600, payout: 0, ...YES };
    expect((await act(actions.adjustSessionAction, adjust)).ok).toBeTruthy();
    expect((await getSessionForStaff(sessionId)).settled).toEqual({
      refundPaise: 60_000,
      payoutPaise: 0,
    });
    const less = await act(actions.adjustSessionAction, { ...adjust, refund: 100 });
    expect(less.error).toMatch(/cannot be taken back/);
    // An empty box is not zero rupees.
    expect((await act(actions.adjustSessionAction, { ...adjust, payout: '' })).error).toBeTruthy();

    const close = { reportId: open!.id, resolution: 'action_taken' };
    expect((await act(actions.closeInsiderReportAction, close)).ok).toBeTruthy();
    expect(await listInsiderReports()).toEqual([]);

    const suspend = { insiderId, reason: 'Asked for money for a referral' };
    expect((await act(actions.suspendInsiderAction, suspend)).error).toMatch(/confirm/i);
    expect((await act(actions.suspendInsiderAction, { ...suspend, ...YES })).ok).toBeTruthy();
    expect(JSON.stringify(await lastAction())).not.toContain('Asked for money');
    expect((await act(actions.liftSuspensionAction, { insiderId })).ok).toBeTruthy();
  });
});

describe('a page that shows personal details', () => {
  const shown = (page: ReactNode) => renderToStaticMarkup(createElement(ToastProvider, null, page));
  const opened = async (action: string) =>
    (await listStaffActions({ limit: 50 })).filter((row) => row.action === action);

  it('of the waitlist gives only a number for those who did not confirm, and is on the record', async () => {
    for (const [email, name] of [
      ['meera@example.test', 'Meera Sample'],
      ['stranger@example.test', 'Typed Bysomeone'],
    ] as const) {
      await joinWaitlist(
        { as: 'hiring', name, email, agree: 'yes', notice: currentNotice().version },
        { ip: null },
      );
    }
    await getPool().query(
      "UPDATE waitlist_entries SET confirmed_at = now() WHERE email = 'meera@example.test'",
    );
    const { default: Page } = await import('./staff/waitlist/page');
    const html = shown(await Page());
    expect(html).toContain('meera@example.test');
    expect(html).toContain('1 not confirmed yet');
    expect(html).not.toMatch(/stranger@|Bysomeone/);
    await Page();
    expect(await opened('waitlist.open')).toMatchObject([
      { staffName: 'Desk One', subjectId: null, detail: {}, outcome: 'done' },
    ]);
  });

  it('of the insider reports is on the record', async () => {
    const { default: Page } = await import('./staff/insiders/page');
    const props = { params: Promise.resolve({}), searchParams: Promise.resolve({}) };
    shown(await Page(props));
    expect(await opened('insider.open_reports')).toHaveLength(1);
  });

  it('of a company’s people is on the record', async () => {
    const { companyId } = await addVerifiedHiringUser('zed', 'zed@harbourline.example', {
      companyName: 'Harbourline (fictional)',
    });
    await holdCompany(companyId, { reason: 'reports', by: `staff:${staff.id}` });
    const { default: Page } = await import('./staff/companies/[companyId]/page');
    const props = {
      params: Promise.resolve({ companyId: String(companyId) }),
      searchParams: Promise.resolve({}),
    };
    const html = shown(await Page(props));
    expect(html).toContain('zed@harbourline.example');
    expect(html).toContain('On hold');
    expect(await opened('company.open_people')).toMatchObject([{ subjectId: companyId }]);
  });

  it('is on nobody’s record when it was refused', async () => {
    jar.clear();
    const { default: Page } = await import('./staff/waitlist/page');
    await expect(Page()).rejects.toThrow('NOT_FOUND');
    expect(await listStaffActions()).toEqual([]);
  });
});

describe('the waitlist', () => {
  const join = (email: string) =>
    joinWaitlist(
      {
        as: 'candidate',
        name: 'Meera Sample',
        email,
        agree: 'yes',
        notice: currentNotice().version,
      },
      { ip: null },
    );

  it('is exported on the record, from our own page only', async () => {
    await join('meera@example.test');
    await getPool().query('UPDATE waitlist_entries SET confirmed_at = now()');
    const response = await exportRoute.POST(exportRequest());
    expect(response.headers.get('Content-Disposition')).toMatch(
      /^attachment; filename="[\w-]+\.csv"$/,
    );
    expect(response.headers.get('Cache-Control')).toContain('no-store');
    expect(await response.text()).toContain('"meera@example.test"');
    expect(await lastAction()).toMatchObject({ action: 'waitlist.export', outcome: 'done' });
    expect((await exportRoute.POST(exportRequest('https://evil.example'))).status).toBe(403);
  });

  it('people are invited after a confirm step, and only the group and the number are on the record', async () => {
    await join('meera@example.test');
    await getPool().query('UPDATE waitlist_entries SET confirmed_at = now()');
    const form = { kind: 'candidate', count: 10 };
    expect((await act(actions.inviteWaitlistAction, form)).error).toMatch(/confirm/i);
    expect((await act(actions.inviteWaitlistAction, { ...form, count: 0, ...YES })).error).toMatch(
      /at least one/,
    );
    expect((await act(actions.inviteWaitlistAction, { ...form, ...YES })).ok).toMatch(/^1 person/);
    expect((await act(actions.inviteWaitlistAction, { ...form, ...YES })).ok).toMatch(/Nobody/);
    expect(await lastAction()).toMatchObject({ action: 'waitlist.invite', outcome: 'done' });
    expect(JSON.stringify(await listStaffActions())).not.toContain('example.test');
  });

  it('entries are deleted by number and by address, and the record holds no address', async () => {
    await join('meera@example.test');
    await join('ben@example.test');
    await getPool().query('UPDATE waitlist_entries SET confirmed_at = now()');
    const { entries } = await listWaitlist();
    const entryId = entries[0]!.id;
    expect((await act(actions.deleteWaitlistEntryAction, { entryId })).error).toMatch(/confirm/i);
    expect((await act(actions.deleteWaitlistEntryAction, { entryId, ...YES })).ok).toBeTruthy();
    const email = 'meera@example.test';
    expect((await act(actions.deleteWaitlistByEmailAction, { email, ...YES })).ok).toBeTruthy();
    expect((await listWaitlist()).entries).toEqual([]);
    expect(JSON.stringify(await listStaffActions())).not.toContain('example.test');
  });
});

it('a page on the web is taken down after a confirm step, for a reason that is on the record', async () => {
  const { rows } = await getPool().query<{ id: number }>(
    'INSERT INTO resume_pages (user_id) VALUES ($1) RETURNING id',
    [world.asha],
  );
  const pageId = rows[0]!.id;
  const fields = { pageId, reason: 'abuse' };
  expect((await act(actions.takeDownPageAction, fields)).error).toMatch(/confirm/i);
  expect((await act(actions.takeDownPageAction, { pageId, ...YES })).error).toMatch(/reason/);
  expect((await act(actions.takeDownPageAction, { ...fields, ...YES })).ok).toMatch(/is down/);
  expect(await lastAction()).toMatchObject({
    action: 'web_page.take_down',
    outcome: 'done',
    subjectId: pageId,
    detail: { reason: 'abuse' },
  });
  expect((await act(actions.allowPageAction, { pageId })).ok).toMatch(/may be published/);
  expect((await act(actions.allowPageAction, { pageId })).error).toMatch(/not held down/);
});

it('signing out ends the session in the database', async () => {
  await expect(actions.staffSignOutAction()).rejects.toThrow('REDIRECT /sign-in');
  const { rows } = await getPool().query('SELECT revoked_at FROM staff_sessions');
  expect(rows[0].revoked_at).toBeInstanceOf(Date);
});
