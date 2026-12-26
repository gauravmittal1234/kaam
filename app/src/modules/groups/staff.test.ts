import { afterAll, beforeEach, describe, expect, it } from 'vitest';
import { closeDb, getPool } from '@/lib/db';
import type { Notice } from '@/ports/notify';
import { overridePorts, resetPorts } from '@/ports/registry';
import { resetDatabase } from '@/test/db';
import { captureNotices } from '@/test/hiring';
import {
  createPost,
  getReportForStaff,
  groupReportsQueue,
  listReportQueue,
  platformDismissReport,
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
