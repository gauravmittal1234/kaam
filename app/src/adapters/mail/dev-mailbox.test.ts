import { afterAll, beforeEach, describe, expect, it } from 'vitest';
import { closeDb, getPool } from '@/lib/db';
import { resetDatabase } from '@/test/db';
import { createTestUser } from '@/test/users';
import { DevMailboxMail, listDevMailbox, simulateDevReply } from './dev-mailbox';

const text = (value: string) => new TextEncoder().encode(value);

describe('DevMailboxMail', () => {
  let asha: number;
  const mail = new DevMailboxMail();
  const message = (key: string) => ({
    accountId: asha,
    idempotencyKey: key,
    fromName: 'Asha Sample',
    to: ['priya@tidewater.example'],
    cc: ['careers@tidewater.example'],
    subject: 'One idea for your checkout',
    bodyText: 'Hello,\n\nAn idea.',
    attachments: [
      { filename: 'case-study.md', contentType: 'text/markdown', content: text('# Idea') },
    ],
  });

  beforeEach(async () => {
    await resetDatabase();
    asha = await createTestUser('asha');
  });
  afterAll(async () => {
    await closeDb();
  });

  it('stores what was sent instead of sending it, and gives it ids', async () => {
    const sent = await mail.send(message('pitch-100-step-0'));
    expect(sent.messageId).toMatch(/^dev-msg-/);
    expect(sent.threadId).toMatch(/^dev-thread-/);
    expect(sent.rfcMessageId).toMatch(/^<.+@dev\.rolish\.invalid>$/);
    const [stored] = await listDevMailbox();
    expect(stored).toMatchObject({
      direction: 'out',
      fromAddress: 'asha@example.test',
      fromName: 'Asha Sample',
      to: ['priya@tidewater.example'],
      cc: ['careers@tidewater.example'],
      subject: 'One idea for your checkout',
      body: 'Hello,\n\nAn idea.',
      attachments: [{ filename: 'case-study.md', contentType: 'text/markdown', text: '# Idea' }],
    });
  });

  it('never stores the same message twice: a repeated key returns the first ids', async () => {
    const first = await mail.send(message('pitch-100-step-0'));
    const again = await mail.send({ ...message('pitch-100-step-0'), subject: 'Changed' });
    expect(again).toEqual(first);
    const { rows } = await getPool().query('SELECT id FROM dev_mailbox_messages');
    expect(rows).toHaveLength(1);
  });

  it('keeps a reply on the thread it answers', async () => {
    const first = await mail.send(message('a'));
    const reply = await mail.send({
      ...message('b'),
      threadId: first.threadId,
      inReplyTo: 'x',
    });
    expect(reply.threadId).toBe(first.threadId);
    expect(reply.messageId).not.toBe(first.messageId);
  });

  it('returns simulated replies for the thread asked about and no other', async () => {
    const one = await mail.send(message('a'));
    const two = await mail.send(message('b'));
    const [stored] = (await listDevMailbox()).filter((item) => item.threadId === one.threadId);
    await simulateDevReply(stored!.id, { body: 'Thanks, let us talk.' });
    const replies = await mail.listThreadReplies({ accountId: asha, threadId: one.threadId });
    expect(replies).toHaveLength(1);
    expect(replies[0]).toMatchObject({
      from: 'priya@tidewater.example',
      bodyText: 'Thanks, let us talk.',
      isAutoSubmitted: false,
      isBounce: false,
    });
    expect(await mail.listThreadReplies({ accountId: asha, threadId: two.threadId })).toEqual([]);
    // Our own sent messages are never returned as replies.
    expect(replies.every((reply) => reply.messageId !== one.messageId)).toBe(true);
  });

  it('does not hand one person’s thread to another account', async () => {
    const sent = await mail.send(message('a'));
    const [stored] = await listDevMailbox();
    await simulateDevReply(stored!.id, { body: 'Hi' });
    const other = await createTestUser('other');
    expect(await mail.listThreadReplies({ accountId: other, threadId: sent.threadId })).toEqual([]);
  });

  it('can simulate an out-of-office and a bounce, and honours "since"', async () => {
    const sent = await mail.send(message('a'));
    const [stored] = await listDevMailbox();
    await simulateDevReply(stored!.id, { body: 'I am away.', kind: 'auto_reply' });
    await simulateDevReply(stored!.id, { body: 'Address not found.', kind: 'bounce' });
    const replies = await mail.listThreadReplies({ accountId: asha, threadId: sent.threadId });
    expect(replies.map((reply) => [reply.isAutoSubmitted, reply.isBounce])).toEqual([
      [true, false],
      [false, true],
    ]);
    expect(replies[1]?.from).toBe('mailer-daemon@tidewater.example');
    const later = new Date(Date.now() + 60_000);
    expect(
      await mail.listThreadReplies({ accountId: asha, threadId: sent.threadId, since: later }),
    ).toEqual([]);
  });

  it('refuses to simulate a reply to something that is not a sent message', async () => {
    await expect(simulateDevReply(999, { body: 'x' })).rejects.toThrow(/not found/i);
  });
});
