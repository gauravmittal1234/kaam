import { afterAll, afterEach, beforeEach, expect, it } from 'vitest';
import { checkFrom, notesFrom } from '@/adapters/fakes/notetaker-responders';
import { closeDb, getPool } from '@/lib/db';
import { checkReplies, getConversation, saveReplyDraft } from '@/modules/outreach';
import { resetPorts } from '@/ports/registry';
import { sessionRequest } from '@/test/notetaker';
import {
  messageRow,
  PRIYA,
  sendPitch,
  setUpOutreachWorld,
  type OutreachWorld,
} from '@/test/outreach';
import { createTestUser } from '@/test/users';
import { draftThankYou, getNotes } from './notes';
import { runSummary } from './summarise';
import { recordAndFinish, TALK } from './testing';
import { runTranscription } from './transcribe';

let world: OutreachWorld;
let messageId: number;
let notesId: number;

beforeEach(async () => {
  world = await setUpOutreachWorld();
  messageId = await sendPitch(world);
  world.llm.hears = true;
  world.llm.answer('notetaker.summary', notesFrom);
  world.llm.answer('notetaker.check', checkFrom());
  notesId = await recordAndFinish(
    world.asha,
    TALK,
    sessionRequest({ interviewId: `int_${world.pitchId}` }),
  );
  await runTranscription(notesId);
  await runSummary(notesId);
});
afterEach(() => resetPorts());
afterAll(() => closeDb());

async function sendJobs(): Promise<number> {
  const { rows } = await getPool().query(
    `SELECT count(*)::int AS n FROM jobs WHERE kind = 'outreach.send'`,
  );
  return rows[0].n;
}

async function replyArrives() {
  const { provider_thread_id: threadId } = await messageRow(messageId);
  world.mail.simulateReply(threadId as string, {
    from: PRIYA,
    fromName: 'Priya Example',
    bodyText: 'Could we talk on Tuesday?',
  });
  world.llm.answer('outreach.classify_reply', () => ({ category: 'wants_call' }));
  await checkReplies(world.pitchId);
}

it('can only be copied while nobody has written back', async () => {
  const notes = await getNotes(world.asha, notesId);
  expect(notes?.thankYouText).toContain('Senior Product Manager, Checkout role');
  expect(notes?.canDraftReply).toBe(false);
  await expect(draftThankYou(world.asha, notesId, 'Thank you.')).rejects.toMatchObject({
    code: 'conflict',
  });
});

it('becomes a reply draft that waits for approval, and is never sent by this', async () => {
  await replyArrives();
  const sentBefore = world.mail.sent.length;
  const jobsBefore = await sendJobs();
  const notes = await getNotes(world.asha, notesId);
  expect(notes?.canDraftReply).toBe(true);
  await draftThankYou(world.asha, notesId, notes?.thankYouText ?? '');
  const draft = (await getConversation(world.asha, world.pitchId))?.draft;
  expect(draft?.status).toBe('needs_approval');
  expect(draft?.body).toMatch(/^Hi Priya,\n\nThank you for taking the time[\s\S]*\n\nAsha Sample$/);
  expect(world.mail.sent).toHaveLength(sentBefore);
  expect(await sendJobs()).toBe(jobsBefore);
});

it('does not write over a reply the candidate has already started', async () => {
  await replyArrives();
  await saveReplyDraft(world.asha, world.pitchId, { body: 'My own words.' });
  await expect(draftThankYou(world.asha, notesId, 'Thank you.')).rejects.toMatchObject({
    code: 'conflict',
  });
  expect((await getConversation(world.asha, world.pitchId))?.draft?.body).toBe('My own words.');
});

it('refuses another candidate and an empty note', async () => {
  await replyArrives();
  const ravi = await createTestUser('ravi');
  await expect(draftThankYou(ravi, notesId, 'Hello')).rejects.toMatchObject({ code: 'not_found' });
  await expect(draftThankYou(world.asha, notesId, '  ')).rejects.toMatchObject({
    code: 'validation',
  });
});
