import { afterAll, afterEach, beforeEach, describe, expect, it } from 'vitest';
import { closeDb, getPool } from '@/lib/db';
import { resetPorts } from '@/ports/registry';
import { APPLIED, setUpApplicationWorld, type ApplicationWorld } from '@/test/applications';
import { createTestUser } from '@/test/users';
import { getOwnRate, getShownRate, listRates } from './index';

/** The numbers read from real records: a pitch sent and taken in by the modules that own them. */

const DAY = 86_400_000;
const later = (days: number) => new Date(APPLIED.getTime() + days * DAY);
const NOW = later(30);
const sql = (text: string, params: unknown[] = []) => getPool().query(text, params);

let w: ApplicationWorld;
beforeEach(async () => {
  w = await setUpApplicationWorld();
  // Rolish went on looking for replies until now.
  await sql('UPDATE pitch_outreach SET last_checked_at = $1', [NOW]);
});
afterEach(() => resetPorts());
afterAll(() => closeDb());

const rate = () => getOwnRate(w.companyId, { now: NOW });
const reply = (category: string, days: number) =>
  sql(
    `INSERT INTO outreach_replies
       (pitch_id, user_id, message_id, provider_message_id, from_address, received_at, body,
        category, category_source)
     SELECT pitch_id, user_id, id, 'r-' || $1 || $2, 'priya@tidewater.example', $3, 'text', $1, 'rule'
     FROM outreach_messages WHERE pitch_id = $4 AND kind = 'first'`,
    [category, String(days), later(days), w.pitchId],
  );

describe('who answers, from the records', () => {
  it('an email and the application made from it are one case, not two', async () => {
    expect(await rate()).toMatchObject({ people: 1, answered: 0, usualDays: null });
    // Nothing is said before the company had its two weeks.
    expect(await getOwnRate(w.companyId, { now: later(13) })).toBeNull();
  });

  it('a person’s reply is an answer; an automatic one and a bounce notice are not', async () => {
    await reply('auto_reply', 0);
    await reply('bounce', 1);
    expect(await rate()).toMatchObject({ answered: 0 });
    await reply('rejected', 3);
    expect(await rate()).toMatchObject({ answered: 1, usualDays: 3 });
  });

  it('a stage change on Rolish is an answer; having arrived there is not', async () => {
    const event = (stage: string, days: number) =>
      sql(
        `INSERT INTO application_events (application_id, kind, stage, occurred_at)
         VALUES ($1, 'stage_changed', $2, $3)`,
        [w.applicationId, stage, later(days)],
      );
    // The application has its own "received" event from the start.
    expect(await rate()).toMatchObject({ answered: 0 });
    await event('not_moving_forward', 5);
    expect(await rate()).toMatchObject({ answered: 1, usualDays: 5 });
  });

  it('a message from the team is an answer; one from the candidate is not', async () => {
    const write = (sender: number, side: string, days: number) =>
      sql(
        `INSERT INTO application_messages (application_id, sender_user_id, sender_side, body, created_at)
         VALUES ($1, $2, $3, 'text', $4)`,
        [w.applicationId, sender, side, later(days)],
      );
    await write(w.asha, 'candidate', 1);
    expect(await rate()).toMatchObject({ answered: 0 });
    await write(w.priya.user.id, 'hiring', 2);
    expect(await rate()).toMatchObject({ answered: 1, usualDays: 2 });
  });

  it('a bounced email counts only from what reached the team on Rolish', async () => {
    await sql('UPDATE outreach_messages SET bounced_at = now() WHERE pitch_id = $1', [w.pitchId]);
    expect(await rate()).toMatchObject({ people: 1 });
    await sql('DELETE FROM application_events');
    await sql('DELETE FROM applications');
    expect(await rate()).toBeNull();
  });

  it('withdrawn or closed early is left out, later it is not', async () => {
    const end = (stage: string, days: number) =>
      sql('UPDATE pitch_outreach SET stage = $1, stage_changed_at = $2 WHERE pitch_id = $3', [
        stage,
        later(days),
        w.pitchId,
      ]);
    for (const stage of ['withdrawn', 'closed']) {
      await end(stage, 4);
      expect(await rate(), stage).toBeNull();
      await end(stage, 20);
      expect(await rate(), stage).toMatchObject({ people: 1, answered: 0 });
    }
  });

  it('a mailbox Rolish can no longer read is not held against the company', async () => {
    const { rows } = await sql(
      `INSERT INTO mailboxes (user_id, address, status, connected_at, disconnected_at)
       VALUES ($1, 'asha@example.test', 'disconnected', $2, $3) RETURNING id`,
      [w.asha, APPLIED, later(2)],
    );
    await sql('UPDATE outreach_messages SET mailbox_id = $1 WHERE status = $2', [
      rows[0].id,
      'sent',
    ]);
    expect(await rate()).toBeNull();
    await reply('interested', 1);
    expect(await rate()).toMatchObject({ answered: 1 });
  });

  it('a deleted pitch, a draft and another company’s pitch are not in it', async () => {
    expect(await getOwnRate(w.zed.companyId, { now: NOW })).toBeNull();
    await sql('UPDATE pitches SET deleted_at = now() WHERE id = $1', [w.pitchId]);
    expect(await rate()).toBeNull();
  });

  it('candidates see it from the tenth person; staff and the company see it before', async () => {
    const add = async (count: number, from: number) => {
      for (let index = 0; index < count; index += 1) {
        const userId = await createTestUser(`person-${from + index}`);
        const { rows } = await sql(
          `INSERT INTO pitches (user_id, role_id, company_id, status)
           VALUES ($1, $2, $3, 'needs_review') RETURNING id`,
          [userId, w.roleId, w.companyId],
        );
        await sql(
          `INSERT INTO applications (role_id, company_id, candidate_user_id, pitch_id, source,
             candidate_name, email_subject, email_body, case_study_body, resume_body, content_hash, created_at)
           VALUES ($1, $2, $3, $4, 'kaam_apply', 'Sample', 's', 'b', 'c', 'r', repeat('a', 64), $5)`,
          [w.roleId, w.companyId, userId, rows[0].id, APPLIED],
        );
      }
    };
    await add(8, 0);
    expect(await getShownRate(w.companyId, { now: NOW })).toBeNull();
    expect(await listRates({ now: NOW })).toMatchObject([
      { companyId: w.companyId, people: 9, isShown: false },
    ]);
    await add(1, 8);
    expect(await getShownRate(w.companyId, { now: NOW })).toMatchObject({
      people: 10,
      answered: 0,
    });
    expect(await listRates({ now: NOW })).toMatchObject([{ people: 10, isShown: true }]);
  });
});
