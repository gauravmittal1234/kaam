import { afterAll, beforeEach, describe, expect, it } from 'vitest';
import { closeDb, getPool } from '@/lib/db';
import { resetDatabase } from '@/test/db';
import { recordAudit } from './audit';

beforeEach(() => resetDatabase());
afterAll(() => closeDb());

describe('recordAudit', () => {
  it('stores who did what to which record', async () => {
    const { rows: userRows } = await getPool().query<{ id: number }>(
      "INSERT INTO users (email, kind) VALUES ('a@example.test', 'candidate') RETURNING id",
    );
    const actorUserId = userRows[0]?.id as number;
    await recordAudit({
      actorUserId,
      action: 'session.created',
      subjectType: 'session',
      subjectId: 100,
      detail: { method: 'code' },
    });
    const { rows } = await getPool().query(
      'SELECT actor_user_id, action, subject_type, subject_id, detail FROM audit_logs',
    );
    expect(rows).toEqual([
      {
        actor_user_id: actorUserId,
        action: 'session.created',
        subject_type: 'session',
        subject_id: 100,
        detail: { method: 'code' },
      },
    ]);
  });

  it('accepts an entry with no actor and no subject', async () => {
    await recordAudit({ action: 'sign_in.rate_limited' });
    const { rows } = await getPool().query('SELECT actor_user_id, detail FROM audit_logs');
    expect(rows).toEqual([{ actor_user_id: null, detail: {} }]);
  });

  it('refuses detail that carries secrets or message content', async () => {
    await expect(recordAudit({ action: 'x', detail: { code: '123456' } })).rejects.toThrow(
      /detail/,
    );
    await expect(recordAudit({ action: 'x', detail: { body: 'Dear…' } })).rejects.toThrow(/detail/);
    await expect(recordAudit({ action: 'x', detail: { token: 't' } })).rejects.toThrow(/detail/);
  });
});
