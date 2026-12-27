import { afterAll, beforeEach, describe, expect, it } from 'vitest';
import { closeDb, getPool } from '@/lib/db';
import { resetDatabase } from '@/test/db';
import { createTestUser } from '@/test/users';
import { DbSendAttempts } from './send-attempts';

let userId: number;
const store = new DbSendAttempts();
const SENT = { messageId: 'm-1', threadId: 't-1', rfcMessageId: '<a@b.example>' };
const KEY = 'pitch-100-step-0-0123456789abcdef';

beforeEach(async () => {
  await resetDatabase();
  userId = await createTestUser('asha');
});
afterAll(() => closeDb());

const rows = async () =>
  (
    await getPool().query<{ finished_at: Date | null; deleted_at: Date | null }>(
      'SELECT finished_at, deleted_at FROM mail_send_attempts ORDER BY id',
    )
  ).rows;

describe('DbSendAttempts', () => {
  it('tells a first attempt from a later one, and the row is there at once for anyone to see', async () => {
    expect(await store.begin(userId, KEY)).toMatchObject({ isFirst: true, done: null });
    // Committed: another connection sees it without this one doing anything more.
    expect(await rows()).toHaveLength(1);
    expect(await store.begin(userId, KEY)).toMatchObject({ isFirst: false, done: null });
    expect(await rows()).toHaveLength(1);
    // Another key, or another mailbox, is its own attempt.
    expect((await store.begin(userId, `${KEY}-x`)).isFirst).toBe(true);
    const other = await createTestUser('other');
    expect((await store.begin(other, KEY)).isFirst).toBe(true);
  });

  it('lets exactly one of two workers be first', async () => {
    const both = await Promise.all([store.begin(userId, KEY), store.begin(userId, KEY)]);
    expect(both.filter((answer) => answer.isFirst)).toHaveLength(1);
  });

  it('answers a finished send from the record', async () => {
    await store.begin(userId, KEY);
    await store.finish(userId, KEY, SENT);
    expect(await store.begin(userId, KEY)).toMatchObject({ isFirst: false, done: SENT });
    // A finished send is never set aside.
    await store.abandon(userId, KEY);
    expect(await store.begin(userId, KEY)).toMatchObject({ isFirst: false, done: SENT });
  });

  it('starts afresh after an attempt that certainly sent nothing, and keeps the old row', async () => {
    await store.begin(userId, KEY);
    await store.abandon(userId, KEY);
    expect(await store.begin(userId, KEY)).toMatchObject({ isFirst: true, done: null });
    const all = await rows();
    expect(all).toHaveLength(2);
    expect(all[0]!.deleted_at).toBeInstanceOf(Date);
    expect(all[1]!.deleted_at).toBeNull();
  });
});
