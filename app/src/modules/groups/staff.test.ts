import { afterAll, beforeEach, describe, expect, it } from 'vitest';
import { closeDb, getPool } from '@/lib/db';
import type { Notice } from '@/ports/notify';
import { NoticeInDoubt } from '@/ports/notify';
import { overridePorts, resetPorts } from '@/ports/registry';
import { resetDatabase } from '@/test/db';
import { captureNotices } from '@/test/hiring';
import {
  createPost,
  getReportForStaff,
  groupReportsQueue,
  listReportQueue,
  platformDismissReport,
  platformRemoveMember,
  platformTakedown,
  reportContent,
  resolveReport,
  sendReportReceipt,
} from './index';
import { hoursAfter, makeWorld, memberIdOf, rejection, type World } from './testing';

let w: World;
let postId: number;
let notices: Notice[];
const STAFF = 'staff:100';
const report = async (category: string, at = hoursAfter(2)) =>
  (
    await reportContent(
      w.asha,
      { kind: 'post', id: postId, category, details: 'my phone is in it' },
      { now: at },
    )
  ).reportId;

beforeEach(async () => {
  await resetDatabase();
  w = await makeWorld();
  postId = (await createPost(w.ben, w.groupId, { body: 'reported words' }, { now: hoursAfter(1) }))
    .postId as number;
  notices = captureNotices();
});
afterAll(async () => {
  resetPorts();
  await closeDb();
});

describe('what staff see of one report', () => {
  it('is the reported words and what a decision needs, and nothing about the reporter', async () => {
    const id = await report('impersonation');
    const view = await getReportForStaff(id, { now: hoursAfter(3) });
    expect(view).toMatchObject({
      reportId: id,
      groupName: 'Product managers, Bengaluru',
      targetKind: 'post',
      targetId: postId,
      subjectName: 'Ben E.',
      reportedText: 'reported words',
      details: 'my phone is in it',
      needsDecision: true,
      isOverdue: false,
      outcome: null,
    });
    const text = JSON.stringify(view);
    expect(text).not.toMatch(/Asha|example\.test/);
    expect(Object.keys(view).filter((key) => /reporter|user|email/i.test(key))).toEqual([]);
  });

  it('counts other reports about the same person, and names a reported member', async () => {
    await report('spam');
    const { reportId } = await reportContent(
      w.chitra,
      { kind: 'member', id: await memberIdOf(w.groupId, w.ben), category: 'harassment' },
      { now: hoursAfter(2) },
    );
    expect(await getReportForStaff(reportId)).toMatchObject({
      targetKind: 'member',
      targetId: null,
      subjectName: 'Ben E.',
      reportedText: null,
      otherReports: 1,
    });
  });

  it('does not exist for a made-up number', async () => {
    expect((await rejection(getReportForStaff(2_000_000))).code).toBe('not_found');
  });
});

describe('acknowledging', () => {
  it('tells the reporter, then records it, once', async () => {
    const id = await report('spam');
    await sendReportReceipt(id, STAFF, { now: hoursAfter(4) });
    await sendReportReceipt(id, STAFF, { now: hoursAfter(5) });
    expect(notices.map((notice) => notice.to)).toEqual(['asha@example.test']);
    expect(notices[0]?.body).toContain(String(id));
    // It repeats neither the words, nor the group, nor who was reported.
    expect(`${notices[0]?.subject} ${notices[0]?.body}`).not.toMatch(
      /reported words|Product managers|Ben|phone/,
    );
    expect((await listReportQueue({ now: hoursAfter(4) }))[0]?.acknowledgedAt).toEqual(
      hoursAfter(4),
    );
  });

  it('records nothing when the message could not be sent', async () => {
    const id = await report('spam');
    overridePorts({
      notify: {
        send: async () => {
          throw new Error('relay down');
        },
      },
    });
    await rejection(sendReportReceipt(id, STAFF));
    expect((await listReportQueue())[0]?.acknowledgedAt).toBeNull();
    notices = captureNotices();
    expect(await sendReportReceipt(id, STAFF)).toEqual({ isSent: true });
    expect(notices).toHaveLength(1);
  });

  it('by several at once sends one message', async () => {
    const id = await report('spam');
    const answers = await Promise.all(
      Array.from({ length: 5 }, (_, n) => sendReportReceipt(id, `staff:${n + 1}`)),
    );
    expect(notices).toHaveLength(1);
    expect(answers.filter((answer) => answer.isSent)).toHaveLength(1);
  });

  it('is not tried again when nobody can say whether the message went out', async () => {
    const id = await report('spam');
    let tries = 0;
    overridePorts({
      notify: {
        send: async () => {
          tries += 1;
          throw new NoticeInDoubt('no answer');
        },
      },
    });
    expect((await rejection(sendReportReceipt(id, STAFF))).message).toMatch(/may not have arrived/);
    expect(await sendReportReceipt(id, STAFF)).toEqual({ isSent: false });
    expect(tries).toBe(1);
  });
});

describe('a decision made twice', () => {
  const records = async () =>
    (await getPool().query('SELECT id, target_kind FROM group_takedowns ORDER BY id')).rows;
  const takeDown = (reportId: number, by = STAFF, at = hoursAfter(3)) =>
    platformTakedown(
      {
        targetKind: 'post',
        targetId: postId,
        reasonCode: 'impersonation',
        actorLabel: by,
        reportId,
        receivedAt: hoursAfter(2),
      },
      { now: at },
    );

  it('takes a post down once, with one record, and gives both the same answer', async () => {
    const id = await report('impersonation');
    const [first, second] = await Promise.all([takeDown(id), takeDown(id, 'staff:101')]);
    expect(await records()).toHaveLength(1);
    expect(second).toEqual(first);
    // Later too: when it was acted on does not move.
    expect(await takeDown(id, STAFF, hoursAfter(90))).toEqual(first);
    expect(await records()).toHaveLength(1);
  });

  it('counts as made for every report about the same post', async () => {
    const one = await report('impersonation');
    const { reportId: other } = await reportContent(
      w.chitra,
      { kind: 'post', id: postId, category: 'spam' },
      { now: hoursAfter(2) },
    );
    await Promise.all([takeDown(one), takeDown(other, 'staff:101')]);
    expect(await records()).toHaveLength(1);
  });

  it('repeats one order once, and records a different order for the same post', async () => {
    const order = (reference: string) =>
      platformTakedown({
        targetKind: 'post',
        targetId: postId,
        reasonCode: 'court_order',
        reference,
        actorLabel: STAFF,
      });
    await Promise.all([order('Order 1'), order('Order 1')]);
    expect(await records()).toHaveLength(1);
    await order('Order 2');
    expect(await records()).toHaveLength(2);
  });

  it('removes a member once, whichever report it came from', async () => {
    const memberId = await memberIdOf(w.groupId, w.ben);
    const about = async (by: number) =>
      (
        await reportContent(
          by,
          { kind: 'member', id: memberId, category: 'harassment' },
          { now: hoursAfter(2) },
        )
      ).reportId;
    const ids = [await about(w.asha), await about(w.chitra)];
    const results = await Promise.all(
      [...ids, ...ids].map((reportId) =>
        platformRemoveMember({ reportId, reasonCode: 'terms', actorLabel: STAFF }),
      ),
    );
    expect(new Set(results.map((result) => result.takedownId)).size).toBe(1);
    expect(await records()).toMatchObject([{ target_kind: 'member' }]);
  });
});

describe('the staff queue', () => {
  const clocks = async (at = hoursAfter(3)) =>
    (await groupReportsQueue.load(at)).map((item) => item.clocks.map((clock) => clock.name));

  it('runs both clocks until each is dealt with', async () => {
    const id = await report('impersonation');
    const [item] = await groupReportsQueue.load(hoursAfter(3));
    expect(item).toEqual({
      id,
      clocks: [
        { name: 'acknowledge', startedAt: hoursAfter(2), dueAt: hoursAfter(26) },
        { name: 'decision', startedAt: hoursAfter(2), dueAt: hoursAfter(4) },
      ],
    });
    await sendReportReceipt(id, STAFF);
    expect(await clocks()).toEqual([['decision']]);
    await platformTakedown({
      targetKind: 'post',
      targetId: postId,
      reasonCode: 'impersonation',
      actorLabel: STAFF,
      reportId: id,
    });
    expect(await clocks()).toEqual([]);
    expect(await getReportForStaff(id)).toMatchObject({
      needsDecision: false,
      outcome: 'content_removed',
    });
  });

  it('keeps only the acknowledgement for a report the group closed itself', async () => {
    const id = await report('spam');
    await resolveReport(w.asha, id, 'dismiss');
    expect(await clocks()).toEqual([['acknowledge']]);
  });

  it('keeps an unacknowledged report after a dismissal', async () => {
    const id = await report('impersonation');
    await platformDismissReport(id, STAFF);
    expect(await clocks()).toEqual([['acknowledge']]);
    const { rows } = await getPool().query('SELECT platform_handled_by FROM group_reports');
    expect(rows[0].platform_handled_by).toBe(STAFF);
  });
});
