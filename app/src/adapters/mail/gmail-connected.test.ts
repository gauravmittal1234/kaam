import { afterAll, afterEach, beforeEach, describe, expect, it } from 'vitest';
import { closeDb, getPool } from '@/lib/db';
import { disconnectMailbox, getMailbox } from '@/modules/mailbox';
import {
  MailDeliveryUnknownError,
  MailNotConnectedError,
  type MailPort,
  type OutboundMail,
} from '@/ports/mail';
import { getPorts } from '@/ports/registry';
import { resetDatabase } from '@/test/db';
import { SEND_SCOPE, type FakeGoogle } from '@/test/fake-google';
import { connectMailbox, useFakeGoogle } from '@/test/google';
import { createTestUser } from '@/test/users';

/** The Gmail adapter as the web server and the worker get it: with real stored connections. */

const ASHA = 'asha.fictional@gmail.example';
const SEND = 'POST /gmail/v1/users/me/messages/send';
let google: FakeGoogle;
let stop: () => Promise<void>;
let mail: MailPort;
let asha: number;
let mailboxId: number;
let message: OutboundMail;

beforeEach(async () => {
  await resetDatabase();
  ({ google, stop } = await useFakeGoogle());
  mail = getPorts().mail;
  asha = await createTestUser('asha');
  await connectMailbox(google, asha, ASHA);
  mailboxId = (await getMailbox(asha))!.id;
  message = {
    accountId: asha,
    mailboxId,
    idempotencyKey: 'pitch-1-step-0-aaaa',
    fromName: 'Asha Demo',
    to: ['priya@tidewater.example'],
    cc: [],
    subject: 'Backend engineer',
    bodyText: 'Hello Priya',
  };
});
afterEach(() => stop());
afterAll(() => closeDb());

const inDoubt = async () => {
  google.failNext(/messages\/send$/, 503, {}, { afterwards: true });
  await expect(mail.send(message)).rejects.toBeInstanceOf(MailDeliveryUnknownError);
};

describe('Gmail through a connected mailbox', () => {
  it('sends from it once, and reads replies on that thread', async () => {
    const sent = await mail.send(message);
    expect(await mail.send(message)).toEqual(sent);
    expect(google.mail).toHaveLength(1);
    expect(sent.rfcMessageId).toMatch(/@mail\.rolish\.in>$/);
    google.receive(sent.threadId, { from: 'Priya <priya@tidewater.example>', body: 'Let us talk' });
    const replies = await mail.listThreadReplies({
      accountId: asha,
      mailboxId,
      threadId: sent.threadId,
    });
    expect(replies).toMatchObject([{ from: 'priya@tidewater.example', bodyText: 'Let us talk' }]);
  });

  it('carries on by itself when Gmail refuses an old access token', async () => {
    google.dropAccessTokens();
    await mail.send(message);
    expect(google.mail).toHaveLength(1);
    expect(await getMailbox(asha)).toMatchObject({ status: 'connected' });
  });

  it('refuses to use another mailbox than the one asked for', async () => {
    await disconnectMailbox(asha, async () => undefined);
    await connectMailbox(google, asha, 'asha.other@gmail.example');
    await expect(mail.send(message)).rejects.toBeInstanceOf(MailNotConnectedError);
    await expect(
      mail.listThreadReplies({ accountId: asha, mailboxId, threadId: 'a1' }),
    ).rejects.toBeInstanceOf(MailNotConnectedError);
    expect(google.mail).toHaveLength(0);
  });

  it('needs reconnecting when Google ended the access or Gmail refuses the permission', async () => {
    google.endAccess(ASHA);
    await expect(mail.send(message)).rejects.toBeInstanceOf(MailNotConnectedError);
    expect(await getMailbox(asha)).toMatchObject({ status: 'needs_reconnect' });
    await connectMailbox(google, asha, ASHA);
    google.failNext(/messages$/, 403, {
      error: { errors: [{ reason: 'insufficientPermissions' }] },
    });
    await expect(mail.send(message)).rejects.toBeInstanceOf(MailNotConnectedError);
    expect(await getMailbox(asha)).toMatchObject({ status: 'needs_reconnect' });
    // Nothing went, so after connecting again the same send may start afresh.
    await connectMailbox(google, asha, ASHA);
    await mail.send(message);
    expect(google.mail).toHaveLength(1);
  });

  it('does not blame the candidate when the Gmail API is switched off for our project', async () => {
    google.failNext(/messages$/, 403, { error: { errors: [{ reason: 'accessNotConfigured' }] } });
    const failure = await mail.send(message).catch((error: unknown) => error);
    expect(failure).not.toBeInstanceOf(MailNotConnectedError);
    expect(String(failure)).toMatch(/not switched on/);
    expect(await getMailbox(asha)).toMatchObject({ status: 'connected' });
  });

  it('never says "not sent" about a send in doubt, whatever goes wrong while checking it', async () => {
    await inDoubt();
    google.endAccess(ASHA);
    google.dropAccessTokens();
    await expect(mail.send(message)).rejects.toBeInstanceOf(MailDeliveryUnknownError);
    await disconnectMailbox(asha, async () => undefined);
    await expect(mail.send(message)).rejects.toBeInstanceOf(MailDeliveryUnknownError);
    await connectMailbox(google, asha, ASHA);
    for (const status of [400, 403, 429, 503]) {
      google.failNext(/messages$/, status);
      await expect(mail.send(message), String(status)).rejects.toBeInstanceOf(
        MailDeliveryUnknownError,
      );
      await connectMailbox(google, asha, ASHA);
    }
    await mail.send(message);
    expect(google.count(SEND)).toBe(1);
    expect(google.mail).toHaveLength(1);
  });

  it('may try again when only the new sign-in failed: the refused request did nothing', async () => {
    google.failNext(/messages\/send$/, 401);
    google.failNext(/token/, 503);
    const failure = await mail.send(message).catch((error: unknown) => error);
    expect(failure).not.toBeInstanceOf(MailDeliveryUnknownError);
    await mail.send(message);
    expect(google.mail).toHaveLength(1);
  });
});

describe('looking a send up by hand', () => {
  const query = () => ({ accountId: asha, mailboxId, idempotencyKey: message.idempotencyKey });

  it('finds a message that did go', async () => {
    await inDoubt();
    const found = await mail.lookUp(query());
    expect(found).toMatchObject({ messageId: google.mail[0]!.id });
    expect(await mail.send(message)).toEqual(found);
  });

  it('answers "not there", and that key is never posted afterwards', async () => {
    google.failNext(/messages\/send$/, 503);
    await expect(mail.send(message)).rejects.toBeInstanceOf(MailDeliveryUnknownError);
    expect(await mail.lookUp(query())).toBeNull();
    // Also a key nothing was ever posted under: a job that is late must not post it now.
    const late = { ...message, idempotencyKey: 'pitch-1-step-0-late' };
    expect(await mail.lookUp({ ...query(), idempotencyKey: late.idempotencyKey })).toBeNull();
    for (const mailToTry of [message, late]) {
      await expect(mail.send(mailToTry)).rejects.toBeInstanceOf(MailDeliveryUnknownError);
    }
    expect(google.mail).toHaveLength(0);
  });

  it('passes on that it could not look', async () => {
    await inDoubt();
    google.failNext(/messages$/, 503);
    await expect(mail.lookUp(query())).rejects.toThrow('Gmail answered 503.');
    await disconnectMailbox(asha, async () => undefined);
    await expect(mail.lookUp(query())).rejects.toBeInstanceOf(MailNotConnectedError);
  });
});

it('keeps every Google secret out of errors and the database', async () => {
  const seen: string[] = [];
  const note = (error: unknown) => {
    seen.push(JSON.stringify(error, Object.getOwnPropertyNames(error as object)));
  };
  google.failNext(/messages$/, 500, { leak: google.secrets });
  await mail.send(message).catch(note);
  google.endAccess(ASHA);
  await mail.send(message).catch(note);
  await connectMailbox(google, asha, ASHA, { scopes: [SEND_SCOPE] });
  const { rows } = await getPool().query(
    `SELECT concat((SELECT json_agg(m) FROM mailboxes m), (SELECT json_agg(l) FROM audit_logs l),
                   (SELECT json_agg(s) FROM mail_send_attempts s)) AS everything`,
  );
  expect(seen).toHaveLength(2);
  for (const secret of google.secrets)
    expect(seen.join() + rows[0].everything).not.toContain(secret);
});
