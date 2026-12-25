import { afterAll, beforeEach, describe, expect, it } from 'vitest';
import { closeDb } from '@/lib/db';
import { resetDatabase } from '@/test/db';
import { DevMailboxNotify, listDevMail } from './dev-mailbox';

beforeEach(() => resetDatabase());
afterAll(() => closeDb());

describe('DevMailboxNotify', () => {
  it('stores the notice instead of sending it', async () => {
    await new DevMailboxNotify().send({
      channel: 'email',
      to: 'Asha.Demo@Example.Test',
      subject: 'Your sign-in code',
      body: 'Code: 123456',
    });
    const mail = await listDevMail();
    expect(mail).toHaveLength(1);
    expect(mail[0]).toMatchObject({
      channel: 'email',
      toAddress: 'asha.demo@example.test',
      subject: 'Your sign-in code',
      body: 'Code: 123456',
    });
  });

  it('lists newest first and respects the limit', async () => {
    const notify = new DevMailboxNotify();
    for (const subject of ['one', 'two', 'three']) {
      await notify.send({ channel: 'email', to: 'a@example.test', subject, body: '-' });
    }
    expect((await listDevMail({ limit: 2 })).map((mail) => mail.subject)).toEqual(['three', 'two']);
  });
});
