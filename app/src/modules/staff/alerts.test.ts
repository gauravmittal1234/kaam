import { afterAll, beforeEach, describe, expect, it } from 'vitest';
import { addStaff, removeStaff } from '@/lib/auth/staff';
import { closeDb, getPool } from '@/lib/db';
import type { Notice } from '@/ports/notify';
import { overridePorts, resetPorts } from '@/ports/registry';
import { resetDatabase } from '@/test/db';
import { captureNotices } from '@/test/hiring';
import { runStaffAlerts, type StaffQueue, type StaffQueueItem } from './index';

const NOW = new Date('2026-12-27T06:00:00Z');
const at = (minutes: number) => new Date(NOW.getTime() + minutes * 60_000);
const HOUR = 60;

let notices: Notice[];
let reports: StaffQueueItem[];
let companies: StaffQueueItem[];
let joined: StaffQueueItem[];
const queues: StaffQueue[] = [
  { key: 'reports', label: 'Group reports', quietMinutes: 30, load: async () => reports },
  { key: 'companies', label: 'Companies', quietMinutes: 30, load: async () => companies },
  { key: 'waitlist', label: 'Waitlist', quietMinutes: 24 * HOUR, load: async () => joined },
];
const run = (minutes: number) => runStaffAlerts({ now: at(minutes), queues });
const plain = (id: number): StaffQueueItem => ({ id, clocks: [] });
/** A report that arrived at `from` and must be decided `hours` later. */
const timed = (id: number, from: number, hours: number): StaffQueueItem => ({
  id,
  clocks: [{ name: 'decision', startedAt: at(from), dueAt: at(from + hours * HOUR) }],
});

beforeEach(async () => {
  await resetDatabase();
  notices = captureNotices();
  reports = [];
  companies = [];
  joined = [];
  await addStaff('desk.one@staff.example.test', 'Desk One');
});
afterAll(async () => {
  resetPorts();
  await closeDb();
});

describe('telling staff that something is waiting', () => {
  it('holds no transaction open while it reads the queues', async () => {
    let held: number | undefined;
    const queue: StaffQueue = {
      key: 'reports',
      label: 'Group reports',
      quietMinutes: 30,
      load: async () => {
        const { rows } = await getPool().query<{ n: number }>(
          `SELECT count(*)::int AS n FROM pg_stat_activity
           WHERE datname = current_database() AND state = 'idle in transaction'`,
        );
        held = rows[0]?.n;
        return [plain(100)];
      },
    };
    expect(await runStaffAlerts({ now: NOW, queues: [queue] })).toEqual({ sent: 1 });
    expect(held).toBe(0);
  });

  it('sends one email for many items, once, to each current staff person', async () => {
    await addStaff('desk.two@staff.example.test', 'Desk Two');
    await addStaff('gone@staff.example.test', 'Gone Person');
    await removeStaff('gone@staff.example.test');
    companies = [plain(100), plain(101), plain(102)];
    reports = [timed(100, 0, 168)];
    await run(0);
    expect(notices.map((notice) => notice.to)).toEqual([
      'desk.one@staff.example.test',
      'desk.two@staff.example.test',
    ]);
    expect(notices[0]?.body).toContain('Companies: 3 new');
    expect(notices[0]?.body).toContain('Group reports: 1 new');
    expect(notices[0]?.body).toContain('/staff');
    await run(60);
    expect(notices).toHaveLength(2);
  });

  it('sends nothing when nothing waits', async () => {
    await run(0);
    expect(notices).toEqual([]);
  });

  it('gathers what comes within half an hour of the last email into the next one', async () => {
    companies = [plain(100)];
    await run(0);
    companies = [plain(100), plain(101)];
    await run(10);
    companies = [plain(100), plain(101), plain(102)];
    await run(20);
    expect(notices).toHaveLength(1);
    await run(31);
    expect(notices).toHaveLength(2);
    expect(notices[1]?.body).toContain('Companies: 2 new');
  });

  it('does not wait half an hour with a two-hour report, but still gathers for five minutes', async () => {
    companies = [plain(100)];
    await run(0);
    reports = [timed(200, 1, 2)];
    await run(2);
    expect(notices).toHaveLength(1);
    await run(5);
    expect(notices).toHaveLength(2);
    expect(notices[1]?.subject).toMatch(/urgent/i);
  });

  it('mentions waitlist joins at most once a day on their own', async () => {
    joined = [plain(1)];
    await run(0);
    joined = [plain(1), plain(2)];
    await run(12 * HOUR);
    expect(notices).toHaveLength(1);
    await run(24 * HOUR);
    expect(notices).toHaveLength(2);
  });
});

describe('a clock', () => {
  it('brings one reminder before it runs out and one email when it has', async () => {
    reports = [timed(100, 0, 36)];
    await run(0);
    await run(26 * HOUR);
    expect(notices).toHaveLength(1);
    await run(27 * HOUR);
    await run(28 * HOUR);
    expect(notices).toHaveLength(2);
    expect(notices[1]?.body).toContain('Group reports: 1 close to its time limit');
    await run(36 * HOUR);
    await run(40 * HOUR);
    expect(notices).toHaveLength(3);
    expect(notices[2]?.body).toContain('Group reports: 1 past its time limit');
  });

  it('of two hours reminds half an hour ahead', async () => {
    reports = [timed(100, 0, 2)];
    await run(0);
    await run(89);
    expect(notices).toHaveLength(1);
    await run(90);
    expect(notices).toHaveLength(2);
  });

  it('that ran out while nothing was running is said once, as late', async () => {
    reports = [timed(100, -5 * HOUR, 2)];
    await run(0);
    await run(60);
    expect(notices).toHaveLength(1);
    expect(notices[0]?.body).toContain('1 past its time limit');
    expect(notices[0]?.body).not.toContain('close to');
  });
});

describe('when it cannot be sent', () => {
  it('is tried again: nothing is marked as said', async () => {
    companies = [plain(100)];
    overridePorts({
      notify: {
        send: async () => {
          throw new Error('relay down');
        },
      },
    });
    await run(0);
    notices = captureNotices();
    await run(1);
    expect(notices).toHaveLength(1);
  });

  it('waits for the first staff person when there is none', async () => {
    await removeStaff('desk.one@staff.example.test');
    companies = [plain(100)];
    await run(0);
    const { rowCount } = await getPool().query('SELECT id FROM staff_alerts');
    expect(rowCount).toBe(0);
    await addStaff('desk.two@staff.example.test', 'Desk Two');
    await run(1);
    expect(notices.map((notice) => notice.to)).toEqual(['desk.two@staff.example.test']);
  });

  it('two workers at once send one email', async () => {
    companies = [plain(100)];
    await Promise.all([run(0), run(0)]);
    expect(notices).toHaveLength(1);
  });

  it('one queue that cannot be read does not silence the others', async () => {
    companies = [plain(100)];
    const broken: StaffQueue = {
      key: 'broken',
      label: 'Broken',
      quietMinutes: 30,
      load: async () => {
        throw new Error('no table');
      },
    };
    await runStaffAlerts({ now: NOW, queues: [broken, ...queues] });
    expect(notices).toHaveLength(1);
  });
});
